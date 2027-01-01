# backend/auth/routes.py
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer
from typing import Dict, Any
import jdatetime
from database import get_connection
import json
from .models import (
    LoginRequest, LoginResponse, UserCreate, UserUpdate,
    UserChangePassword, RefreshTokenRequest, TokenResponse,
    UserResponse, PermissionsUpdate
)
from .dependencies import get_current_user, require_admin, require_manager_or_admin
from .permissions import (
    PERMISSION_GROUPS, ALL_PERMISSIONS, ADMIN_ONLY_GRANTABLE,
    parse_permissions, require_user_manager,
    require_permissions_manager, require_any_permission
)
from .utils import (
    hash_password, verify_password, create_access_token, 
    create_refresh_token, decode_token, get_current_jalali_datetime
)
from .hierarchy import get_subtree_ids, validate_parent, can_manage_user
from database import get_connection, log_activity, get_changes
from fastapi import Request
from .permissions import DEFAULT_PERMISSIONS

router = APIRouter(prefix='/api/auth', tags=['authentication'])

# ============================================
# APIهای احراز هویت
# ============================================

@router.post('/login', response_model=LoginResponse)
async def login(request: LoginRequest):
    from tenant_manager import tenant_manager
    from database import get_connection

    # ۱. بررسی لاگین سوپر ادمین
    super_admin = tenant_manager.authenticate_superadmin(request.username, request.password)
    if super_admin:
        access_token = create_access_token(super_admin)
        refresh_token = create_refresh_token(super_admin)
        return LoginResponse(
            access_token=access_token, refresh_token=refresh_token,
            user=UserResponse(**super_admin)
        )

    # ۲. بررسی لاگین کاربران عادی (نیاز به tenant_slug دارند)
    if not request.tenant_slug:
        raise HTTPException(status_code=400, detail="نامک مجموعه (tenant_slug) الزامی است")

    tenant = tenant_manager.get_tenant_by_slug(request.tenant_slug)
    if not tenant:
        raise HTTPException(status_code=404, detail="مجموعه یافت نشد یا غیرفعال است")

    # اتصال به دیتابیس اختصاصی همین مجموعه
    conn = get_connection(db_path=tenant['db_path'])
    cursor = conn.cursor()
    cursor.execute("SELECT id, username, password, full_name, role, is_active, permissions, parent_id, last_login, created_at, updated_at FROM users WHERE username = ?", (request.username,))
    user = cursor.fetchone()
    conn.close()

    if not user or not user['is_active']:
        raise HTTPException(status_code=401, detail="نام کاربری یا رمز عبور اشتباه است / حساب غیرفعال است")

    user = dict(user)
    if not verify_password(request.password, user['password']):
        raise HTTPException(status_code=401, detail="نام کاربری یا رمز عبور اشتباه است")

    # به‌روزرسانی آخرین ورود
    conn = get_connection(db_path=tenant['db_path'])
    cursor = conn.cursor()
    now = get_current_jalali_datetime()
    cursor.execute("UPDATE users SET last_login = ? WHERE id = ?", (now, user['id']))
    conn.commit()
    conn.close()

    # ساخت توکن با در نظر گرفتن مسیر دیتابیس
    user_data = {
        'sub': user['username'],
        'id': user['id'],
        'role': user['role'],
        'full_name': user['full_name'],
        'tenant_db_path': tenant['db_path'], # ✅ مسیر دیتابیس در توکن ذخیره می‌شود
        'tenant_name': tenant['name']
    }
    
    access_token = create_access_token(user_data)
    refresh_token = create_refresh_token(user_data)
    
    user_response = UserResponse(
        id=user['id'], username=user['username'], full_name=user['full_name'], role=user['role'],
        is_active=user['is_active'], last_login=user.get('last_login'), created_at=user['created_at'],
        updated_at=user['updated_at'], permissions=parse_permissions(user.get('permissions')), parent_id=user.get('parent_id')
    )
    return LoginResponse(access_token=access_token, refresh_token=refresh_token, user=user_response)


@router.post('/refresh', response_model=TokenResponse)
async def refresh_token(request: RefreshTokenRequest):
    """رفرش توکن بدون نیاز به اکسس توکن فعلی (جلوگیری از حلقه معیوب ۴۰۱)"""
    payload = decode_token(request.refresh_token)
    if not payload or payload.get('type') != 'refresh':
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="توکن رفرش نامعتبر یا منقضی شده")

    username = payload.get('sub')
    tenant_db_path = payload.get('tenant_db_path')
    
    if not username or not tenant_db_path:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="توکن رفرش نامعتبر است (اطلاعات مجموعه یافت نشد)")

    # اتصال به دیتابیس صحیح مستاجر
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, username, full_name, role FROM users WHERE username = ? AND is_active = 1",
        (username,)
    )
    user = cursor.fetchone()
    conn.close()

    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="کاربر یافت نشد یا غیرفعال است")

    user = dict(user)
    
    # ✅ حیاتی: حفظ tenant_db_path در توکن جدید
    user_data = {
        'sub': user['username'],
        'id': user['id'],
        'role': user['role'],
        'full_name': user['full_name'],
        'tenant_db_path': tenant_db_path,
        'tenant_name': payload.get('tenant_name', '')
    }
    
    access_token = create_access_token(user_data)
    return TokenResponse(access_token=access_token)


@router.post('/logout')
async def logout(current_user: Dict = Depends(get_current_user), req: Request = None):
    ip = req.client.host if req and req.client else "Unknown"

    log_activity(
        current_user['id'],
        current_user['full_name'],
        current_user['role'],
        "خروج از سیستم",
        f"خروج از حساب کاربری از IP: {ip}",
        ip
    )

    return {"message": "با موفقیت خارج شدید"}


@router.get('/me', response_model=UserResponse)
async def get_me(current_user: Dict = Depends(get_current_user)):
    profile_image = None
    tenant_db_path = current_user.get('tenant_db_path')

    if tenant_db_path:
        conn = get_connection(db_path=tenant_db_path)
        try:
            cursor = conn.cursor()

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS user_profiles (
                    user_id INTEGER PRIMARY KEY,
                    profile_image TEXT,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                )
            """)

            cursor.execute(
                "SELECT profile_image FROM user_profiles WHERE user_id = ?",
                (current_user['id'],)
            )

            profile = cursor.fetchone()
            if profile:
                profile_image = profile['profile_image']

        finally:
            conn.close()

    return UserResponse(
        id=current_user['id'],
        username=current_user['username'],
        full_name=current_user['full_name'],
        role=current_user['role'],
        is_active=current_user['is_active'],
        last_login=current_user.get('last_login'),
        created_at=current_user['created_at'],
        updated_at=current_user['updated_at'],
        permissions=parse_permissions(current_user.get('permissions')),
        parent_id=current_user.get('parent_id'),
        profile_image=profile_image
    )


@router.put('/profile')
async def update_profile(
    data: Dict[str, Any],
    current_user: Dict = Depends(get_current_user),
    req: Request = None
):
    full_name = str(data.get('full_name') or '').strip()
    profile_image = data.get('profile_image')

    if not full_name:
        raise HTTPException(
            status_code=400,
            detail="نام و نام خانوادگی الزامی است"
        )

    if profile_image is not None:
        valid_formats = (
            'data:image/jpeg;base64,',
            'data:image/png;base64,',
            'data:image/webp;base64,'
        )

        if (
            not isinstance(profile_image, str)
            or not profile_image.startswith(valid_formats)
        ):
            raise HTTPException(
                status_code=400,
                detail="فرمت تصویر معتبر نیست"
            )

        if len(profile_image) > 2_800_000:
            raise HTTPException(
                status_code=413,
                detail="حجم تصویر بیش از حد مجاز است"
            )

    tenant_db_path = current_user.get('tenant_db_path')

    if not tenant_db_path:
        raise HTTPException(
            status_code=400,
            detail="این حساب امکان ویرایش پروفایل را ندارد"
        )

    conn = get_connection(db_path=tenant_db_path)

    try:
        cursor = conn.cursor()

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS user_profiles (
                user_id INTEGER PRIMARY KEY,
                profile_image TEXT,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        """)

        cursor.execute("""
            UPDATE users
            SET full_name = ?, updated_at = ?
            WHERE id = ?
        """, (
            full_name,
            get_current_jalali_datetime(),
            current_user['id']
        ))

        if profile_image is not None:
            cursor.execute("""
                INSERT INTO user_profiles (user_id, profile_image)
                VALUES (?, ?)
                ON CONFLICT(user_id)
                DO UPDATE SET profile_image = excluded.profile_image
            """, (
                current_user['id'],
                profile_image
            ))

        conn.commit()

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()

    ip = req.client.host if req and req.client else "Unknown"

    log_activity(
        current_user['id'],
        full_name,
        current_user['role'],
        "ویرایش حساب",
        "اطلاعات حساب ویرایش شد",
        ip
    )

    return {
        "message": "اطلاعات حساب با موفقیت ذخیره شد",
        "full_name": full_name,
        "profile_image": profile_image
    }


@router.post('/change-password')
async def change_password(request: UserChangePassword, current_user: Dict = Depends(get_current_user), req: Request = None):
    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT password, full_name FROM users WHERE id = ?", (current_user['id'],))
    result = cursor.fetchone()
    
    if not result:
        conn.close()
        raise HTTPException(status_code=404, detail="کاربر یافت نشد")
    
    result = dict(result)
    if not verify_password(request.current_password, result['password']):
        conn.close()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="رمز عبور فعلی اشتباه است")
    
    new_hashed = hash_password(request.new_password)
    cursor.execute("UPDATE users SET password = ?, updated_at = ? WHERE id = ?", (new_hashed, get_current_jalali_datetime(), current_user['id']))
    conn.commit()
    conn.close()
    
    ip = req.client.host if req else "Unknown"
    log_activity(current_user['id'], current_user['full_name'], current_user['role'], "تغییر رمز عبور", f"رمز عبور کاربر {result['full_name']} تغییر کرد", ip)
    
    return {"message": "رمز عبور با موفقیت تغییر کرد"}


# ============================================
# APIهای مدیریت کاربران (فقط مدیر کل)
# ============================================

@router.get('/users', response_model=list[UserResponse])
async def get_users(current_user: Dict = Depends(require_any_permission('user.manage', 'user.permissions'))):
    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    
    # ✅ کوئری اصلاح‌شده با LEFT JOIN برای دریافت مستقیم نام بالاسری
    base_query = """
        SELECT u.id, u.username, u.full_name, u.role, u.is_active, u.parent_id, 
               u.sales_target, u.target_date, u.target_start, u.permissions, 
               u.last_login, u.created_at, u.updated_at,
               p.full_name AS parent_name
        FROM users u
        LEFT JOIN users p ON u.parent_id = p.id
    """
    
    if current_user['role'] == 'admin':
        cursor.execute(base_query + " ORDER BY u.id DESC")
    else:
        ids = get_subtree_ids(current_user['id'])
        ph = ",".join("?" * len(ids))
        cursor.execute(base_query + f" WHERE u.id IN ({ph}) ORDER BY u.id DESC", ids)
        
    users = cursor.fetchall()
    conn.close()
    
    out = []
    for u in users:
        d = dict(u)
        d['permissions'] = parse_permissions(d.get('permissions'))
        out.append(UserResponse(**d))
    return out

@router.get('/users/all-active')
async def get_all_active_users(current_user: Dict = Depends(get_current_user)):
    """دریافت لیست تمام کاربران فعال (بدون فیلتر سلسله‌مراتب) مخصوص واگذاری"""
    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT id, username, full_name, role FROM users WHERE is_active = 1 ORDER BY full_name")
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return rows

@router.get('/users/{user_id}', response_model=UserResponse)
async def get_user(user_id: int, current_user: Dict = Depends(require_any_permission('user.manage', 'user.permissions'))):
    if current_user['role'] != 'admin' and user_id not in get_subtree_ids(current_user['id']):
        raise HTTPException(403, "شما به این کاربر دسترسی ندارید")
    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path); cursor = conn.cursor()
    cursor.execute("SELECT id, username, full_name, role, is_active, parent_id, sales_target, target_date, target_start, permissions, last_login, created_at, updated_at FROM users WHERE id = ?", (user_id,))
    user = cursor.fetchone(); conn.close()
    if not user: raise HTTPException(404, "کاربر یافت نشد")
    d = dict(user); d['permissions'] = parse_permissions(d.get('permissions'))
    return UserResponse(**d)

@router.post('/users', response_model=UserResponse)
async def create_user(user_data: UserCreate, current_user: Dict = Depends(require_user_manager), req: Request = None):
    # ۱. تعیین مسیر دیتابیس مقصد (حیاتی برای سوپرادمین)
    target_tenant_db_path = current_user.get('tenant_db_path')
    
    if not target_tenant_db_path:
        if not getattr(user_data, 'tenant_slug', None):
            raise HTTPException(status_code=400, detail="سوپر ادمین باید نامک مجموعه (tenant_slug) را برای ساخت کاربر ارسال کند.")
        
        from tenant_manager import tenant_manager
        tenant = tenant_manager.get_tenant_by_slug(user_data.tenant_slug)
        if not tenant:
            raise HTTPException(status_code=404, detail="مجموعه (tenant) با این نامک یافت نشد")
        target_tenant_db_path = tenant['db_path']

    # ۲. بررسی دسترسی‌ها
    if current_user['role'] != 'admin':
        if user_data.role != 'marketer':
            raise HTTPException(403, "فقط مدیر کل می‌تواند مدیر/مدیر کل بسازد")
        parent_id = current_user['id']
    else:
        parent_id = None if user_data.role == 'admin' else validate_parent(user_data.role, user_data.parent_id)

    # ۳. اتصال به دیتابیس صحیح و ساخت کاربر
    conn = get_connection(db_path=target_tenant_db_path)
    cursor = conn.cursor()
    
    cursor.execute("SELECT id FROM users WHERE username = ?", (user_data.username,))
    if cursor.fetchone():
        conn.close()
        raise HTTPException(400, "نام کاربری قبلاً در این مجموعه ثبت شده است")

    hashed = hash_password(user_data.password)
    now = get_current_jalali_datetime()
    today_j = str(jdatetime.date.today()).replace('-', '/')
    t_date = (user_data.target_date or '').replace('-', '/') or None
    t_start = today_j if (user_data.sales_target or 0) > 0 else None

    default_perms = DEFAULT_PERMISSIONS if user_data.role != 'admin' else []

    cursor.execute("""INSERT INTO users
        (username, password, full_name, role, is_active, parent_id, sales_target, target_date, target_start, permissions, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
        (user_data.username, hashed, user_data.full_name, user_data.role, 1, parent_id,
         user_data.sales_target or 0, t_date, t_start, json.dumps(default_perms), now, now))
    
    uid = cursor.lastrowid
    conn.commit()
    conn.close()

    # ۴. لاگ فعالیت
    ip = req.client.host if req else "Unknown"
    log_activity(current_user['id'], current_user['full_name'], current_user['role'], "ساخت کاربر", f"کاربر {user_data.username} ساخته شد", ip)

    return UserResponse(
        id=uid, username=user_data.username, full_name=user_data.full_name, role=user_data.role,
        is_active=True, parent_id=parent_id, created_at=now, updated_at=now, permissions=default_perms
    )

@router.put('/users/{user_id}', response_model=UserResponse)
async def update_user(user_id: int, user_data: UserUpdate, current_user: Dict = Depends(require_user_manager), req: Request = None):
    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path); cursor = conn.cursor()
    cursor.execute("SELECT id, role, parent_id, sales_target, target_date, full_name FROM users WHERE id = ?", (user_id,))
    target = cursor.fetchone()
    if not target:
        conn.close(); raise HTTPException(404, "کاربر یافت نشد")
    t = dict(target)
    
    if not can_manage_user(current_user, user_id):
        conn.close(); raise HTTPException(403, "شما به این کاربر دسترسی ندارید")
    if current_user['role'] != 'admin':
        if t['role'] == 'admin':
            conn.close(); raise HTTPException(403, "فقط مدیر کل می‌تواند کاربران مدیر کل را ویرایش کند")
        if user_data.role is not None or user_data.parent_id is not None:
            conn.close(); raise HTTPException(403, "تغییر نقش/بالاسری فقط توسط مدیر کل")
            
    updates, params = [], []
    if user_data.full_name is not None: updates.append("full_name = ?"); params.append(user_data.full_name)
    if user_data.role is not None: updates.append("role = ?"); params.append(user_data.role)
    if user_data.is_active is not None: updates.append("is_active = ?"); params.append(1 if user_data.is_active else 0)
    
    if current_user['role'] == 'admin' and (user_data.role is not None or user_data.parent_id is not None):
        eff_role = user_data.role or t['role']
        eff_parent = None if eff_role == 'admin' else (user_data.parent_id if user_data.parent_id is not None else t['parent_id'])
        updates.append("parent_id = ?"); params.append(validate_parent(eff_role, eff_parent, exclude_user_id=user_id))
        
    if user_data.sales_target is not None or user_data.target_date is not None:
        new_target = user_data.sales_target if user_data.sales_target is not None else (t.get('sales_target') or 0)
        new_date = user_data.target_date if user_data.target_date is not None else t.get('target_date')
        new_date = (new_date or '').replace('-', '/') or None
        updates.append("sales_target = ?"); params.append(new_target)
        updates.append("target_date = ?"); params.append(new_date)
        if new_target != (t.get('sales_target') or 0) or new_date != (t.get('target_date') or None):
            updates.append("target_start = ?"); params.append(str(jdatetime.date.today()).replace('-', '/'))
            
    if updates:
        # برای لاگ‌گیری، ابتدا داده‌های قدیم را می‌گیریم
        old_data = {k: t.get(k) for k in ['full_name', 'role', 'is_active', 'parent_id', 'sales_target', 'target_date']}
        
        updates.append("updated_at = ?"); params.append(get_current_jalali_datetime()); params.append(user_id)
        cursor.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = ?", params); conn.commit()
        
        # ساخت داده‌های جدید برای مقایسه
        new_data = old_data.copy()
        if user_data.full_name is not None: new_data['full_name'] = user_data.full_name
        if user_data.role is not None: new_data['role'] = user_data.role
        if user_data.is_active is not None: new_data['is_active'] = 1 if user_data.is_active else 0
        if user_data.sales_target is not None: new_data['sales_target'] = user_data.sales_target
        if user_data.target_date is not None: new_data['target_date'] = user_data.target_date
        
        labels = {'full_name': 'نام کامل', 'role': 'نقش', 'is_active': 'وضعیت فعال', 'parent_id': 'بالاسری', 'sales_target': 'تارگت فروش', 'target_date': 'تاریخ تارگت'}
        changes = get_changes(old_data, new_data, labels=labels)
        
        if changes != "بدون تغییر مشخص":
            ip = req.client.host if req else "Unknown"
            log_activity(current_user['id'], current_user['full_name'], current_user['role'], "ویرایش کاربر", f"کاربر {t['full_name']} ویرایش شد | تغییرات: {changes}", ip)
            
    cursor.execute("SELECT id,username,full_name,role,is_active,parent_id,sales_target, target_date, target_start,permissions,last_login,created_at,updated_at FROM users WHERE id=?", (user_id,))
    d = dict(cursor.fetchone()); conn.close()
    d['permissions'] = parse_permissions(d.get('permissions'))
    return UserResponse(**d)

@router.get('/users/{user_id}/dependencies')
async def get_user_dependencies(
    user_id: int,
    current_user: Dict = Depends(require_user_manager)
):
    """بررسی دقیق داده‌های متصل به یک کاربر قبل از حذف"""
    if not can_manage_user(current_user, user_id):
        raise HTTPException(403, "شما به این کاربر دسترسی ندارید")
        
    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    
    cursor.execute("SELECT id, username, full_name FROM users WHERE id = ?", (user_id,))
    user = cursor.fetchone()
    if not user:
        conn.close()
        raise HTTPException(404, "کاربر یافت نشد")
    
    user = dict(user)
    username = user['username']
    
    # ۱. شمارش مشتریان (تسک‌ها و تعاملات به صورت زنجیره‌ای به مشتری متصل هستند)
    cursor.execute("SELECT COUNT(*) as count FROM customers WHERE representative = ?", (username,))
    customers_count = cursor.fetchone()['count']
    
    # ۲. شمارش فاکتورها (متصل به مشتریان این نماینده)
    cursor.execute("""
        SELECT COUNT(*) as count FROM invoices i
        INNER JOIN customers c ON i.customer_id = c.id
        WHERE c.representative = ?
    """, (username,))
    invoices_count = cursor.fetchone()['count']
    
    # ۳. شمارش زیرمجموعه‌ها
    cursor.execute("SELECT COUNT(*) as count FROM users WHERE parent_id = ?", (user_id,))
    subordinates_count = cursor.fetchone()['count']
    
    conn.close()
    
    return {
        "username": username,
        "full_name": user['full_name'],
        "customers_count": customers_count,
        "invoices_count": invoices_count,
        "subordinates_count": subordinates_count,
        "has_data": (customers_count > 0 or invoices_count > 0 or subordinates_count > 0)
    }

@router.delete('/users/{user_id}')
async def delete_user(
    user_id: int,
    cascade: bool = False,
    transfer_to: str = None,
    current_user: Dict = Depends(require_user_manager),
    req: Request = None
):
    """حذف کاربر با قابلیت انتقال داده‌ها یا حذف کامل آن‌ها"""
    if user_id == current_user['id']:
        raise HTTPException(status_code=400, detail="نمی‌توانید خودتان را حذف کنید")
    
    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    
    cursor.execute("SELECT id, role, username, full_name FROM users WHERE id = ?", (user_id,))
    target = cursor.fetchone()
    
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="کاربر یافت نشد")
    
    t = dict(target)
    if t['role'] == 'admin' and current_user['role'] != 'admin':
        conn.close()
        raise HTTPException(403, "فقط مدیر کل می‌تواند مدیر کل را حذف کند")
    
    if not can_manage_user(current_user, user_id):
        conn.close()
        raise HTTPException(403, "شما به این کاربر دسترسی ندارید")
    
    username = t['username']
    
    try:
        # سناریو ۱: انتقال داده‌ها به کاربر دیگر
        if transfer_to:
            cursor.execute("SELECT id FROM users WHERE username = ?", (transfer_to,))
            new_user = cursor.fetchone()
            if not new_user:
                raise HTTPException(400, "کاربر مقصد برای انتقال یافت نشد")
            
            new_user_id = new_user['id']
            
            # انتقال مشتریان (تسک‌ها و تعاملات به دلیل وابستگی به مشتری، خودکار منتقل می‌شوند)
            cursor.execute("UPDATE customers SET representative = ? WHERE representative = ?", (transfer_to, username))
            # انتقال تسک‌های تقویم شخصی
            cursor.execute("UPDATE calendar_tasks SET user_id = ? WHERE user_id = ?", (new_user_id, user_id))
            # ✅ انتقال زیرمجموعه‌ها به مدیر جدید
            cursor.execute("UPDATE users SET parent_id = ? WHERE parent_id = ?", (new_user_id, user_id))
            
        # سناریو ۲: حذف کامل داده‌ها (Cascade)
        if cascade:
            # ✅ آزادسازی زیرمجموعه‌ها (حذف اکانت آن‌ها اشتباه است، فقط بالاسری را NULL می‌کنیم)
            cursor.execute("UPDATE users SET parent_id = NULL WHERE parent_id = ?", (user_id,))
            # حذف تسک‌های تقویم
            cursor.execute("DELETE FROM calendar_tasks WHERE user_id = ?", (user_id,))
            # حذف مشتریان (و به تبع آن تسک‌ها، تعاملات و فاکتورهایشان به دلیل ON DELETE CASCADE)
            cursor.execute("DELETE FROM customers WHERE representative = ?", (username,))
        
        # در نهایت حذف خود کاربر
        cursor.execute("DELETE FROM users WHERE id = ?", (user_id,))
        conn.commit()
        
        # لاگ فعالیت
        ip = req.client.host if req else "Unknown"
        action_desc = f"کاربر '{t['full_name']}' حذف شد. "
        if transfer_to:
            action_desc += f"تمامی داده‌ها و زیرمجموعه‌ها به کاربر '{transfer_to}' منتقل شد."
        elif cascade:
            action_desc += "تمامی داده‌های متصل حذف و زیرمجموعه‌ها آزاد شدند."
            
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], "حذف کاربر", action_desc, ip)
        
        return {"message": "کاربر با موفقیت حذف شد"}
        
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        print(f"❌ خطا در حذف کاربر: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.patch('/users/{user_id}/toggle-active')
async def toggle_user_active(user_id: int, current_user: Dict = Depends(require_user_manager), req: Request = None):
    if user_id == current_user['id']:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="نمی‌توانید خودتان را غیرفعال کنید")
    
    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT id, is_active, role, full_name FROM users WHERE id = ?", (user_id,))
    user = cursor.fetchone()
    
    if not user:
        conn.close()
        raise HTTPException(status_code=404, detail="کاربر یافت نشد")
    
    user = dict(user)
    if user['role'] == 'admin' and current_user['role'] != 'admin':
        conn.close()
        raise HTTPException(403, "فقط مدیر کل می‌تواند وضعیت مدیر کل را تغییر دهد")
    
    if not can_manage_user(current_user, user_id):
        raise HTTPException(403, "شما به این کاربر دسترسی ندارید")
    
    new_status = 0 if user['is_active'] else 1
    cursor.execute("UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?", (new_status, get_current_jalali_datetime(), user_id))
    conn.commit()
    conn.close()
    
    status_text = "فعال" if new_status else "غیرفعال"
    ip = req.client.host if req else "Unknown"
    log_activity(current_user['id'], current_user['full_name'], current_user['role'], "تغییر وضعیت کاربر", f"کاربر '{user['full_name']}' {status_text} شد", ip)
    
    return {"message": f"وضعیت کاربر به {status_text} تغییر کرد", "is_active": bool(new_status)}

@router.get('/permissions')
async def get_permissions_catalog(current_user: Dict = Depends(require_permissions_manager)):
    """کاتالوگ دسترسی‌ها برای ساخت مودال"""
    return {"groups": PERMISSION_GROUPS}


@router.put('/users/{user_id}/permissions')
async def update_user_permissions(user_id: int, data: PermissionsUpdate, current_user: Dict = Depends(require_permissions_manager), req: Request = None):
    if user_id == current_user['id']:
        raise HTTPException(400, "دسترسی‌های خودتان را نمی‌توانید تغییر دهید")

    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT id, role, full_name, permissions FROM users WHERE id = ?", (user_id,))
    target = cursor.fetchone()
    if not target:
        conn.close()
        raise HTTPException(404, "کاربر یافت نشد")
    
    t = dict(target)
    if t['role'] == 'admin':
        conn.close()
        raise HTTPException(400, "مدیر کل همه دسترسی‌ها را دارد")
    if not can_manage_user(current_user, user_id):
        raise HTTPException(403, "شما به این کاربر دسترسی ندارید")

    old_perms = parse_permissions(t.get('permissions'))
    new_perms = [p for p in data.permissions if p in ALL_PERMISSIONS]
    if current_user['role'] != 'admin':
        new_perms = [p for p in new_perms if p not in ADMIN_ONLY_GRANTABLE]

    cursor.execute("UPDATE users SET permissions = ?, updated_at = ? WHERE id = ?", (json.dumps(new_perms), get_current_jalali_datetime(), user_id))
    conn.commit()
    conn.close()
    
    # لاگ تغییرات دسترسی
    added = [p for p in new_perms if p not in old_perms]
    removed = [p for p in old_perms if p not in new_perms]
    details = []
    if added: details.append(f"افزوده شد: {', '.join(added)}")
    if removed: details.append(f"حذف شد: {', '.join(removed)}")
    
    ip = req.client.host if req else "Unknown"
    log_activity(current_user['id'], current_user['full_name'], current_user['role'], "تغییر دسترسی‌ها", f"دسترسی‌های کاربر '{t['full_name']}' تغییر کرد. ({' | '.join(details)})", ip)
    
    return {"message": "دسترسی‌ها ذخیره شد", "permissions": new_perms}

@router.get('/supervisors')
async def get_supervisors(role: str, current_user: Dict = Depends(require_user_manager)):
    if current_user['role'] != 'admin':
        if role == 'marketer':
            return [{"id": current_user['id'], "full_name": current_user['full_name'], "username": current_user['username'], "role": current_user['role']}]
        return []
    target = 'admin' if role == 'manager' else 'manager'
    conn = tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path); cur = conn.cursor()
    cur.execute("SELECT id, full_name, username, role FROM users WHERE role = ? AND is_active = 1 ORDER BY full_name", (target,))
    rows = [dict(r) for r in cur.fetchall()]; conn.close(); return rows