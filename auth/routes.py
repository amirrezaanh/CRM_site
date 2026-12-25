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

router = APIRouter(prefix='/api/auth', tags=['authentication'])

# ============================================
# APIهای احراز هویت
# ============================================

@router.post('/login', response_model=LoginResponse)
async def login(request: LoginRequest):
    """ورود به سیستم"""
    conn = get_connection()
    cursor = conn.cursor()
    
    # بررسی وجود کاربر
    cursor.execute(
        "SELECT id, username, password, full_name, role, is_active, last_login, created_at, updated_at FROM users WHERE username = ?",
        (request.username,)
    )
    user = cursor.fetchone()
    
    if not user:
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="نام کاربری یا رمز عبور اشتباه است"
        )
    
    # ✅ تبدیل به dict برای دسترسی راحت‌تر
    user = dict(user)
    
    if not user['is_active']:
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="حساب کاربری غیرفعال است. با مدیر سیستم تماس بگیرید."
        )
    
    # بررسی رمز عبور
    if not verify_password(request.password, user['password']):
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="نام کاربری یا رمز عبور اشتباه است"
        )
    
    # به‌روزرسانی آخرین ورود
    now = get_current_jalali_datetime()
    cursor.execute(
        "UPDATE users SET last_login = ? WHERE id = ?",
        (now, user['id'])
    )
    conn.commit()
    conn.close()
    
    # ایجاد توکن‌ها
    user_data = {
        'sub': user['username'],
        'id': user['id'],
        'role': user['role'],
        'full_name': user['full_name']
    }
    
    access_token = create_access_token(user_data)
    refresh_token = create_refresh_token(user_data)
    
    # ✅ استفاده از user.get() حالا کار می‌کند چون dict شده
    user_response = UserResponse(
        id=user['id'],
        username=user['username'],
        full_name=user['full_name'],
        role=user['role'],
        is_active=user['is_active'],
        last_login=user.get('last_login'),
        created_at=user['created_at'],
        updated_at=user['updated_at'],
        permissions=parse_permissions(user.get('permissions'))
    )
    
    return LoginResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user=user_response
    )


@router.post('/refresh', response_model=TokenResponse)
async def refresh_token(request: RefreshTokenRequest):
    """رفرش توکن دسترسی با استفاده از رفرش توکن"""
    payload = decode_token(request.refresh_token)
    
    if not payload or payload.get('type') != 'refresh':
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="توکن رفرش نامعتبر یا منقضی شده"
        )
    
    username = payload.get('sub')
    if not username:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="توکن نامعتبر"
        )
    
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, username, full_name, role FROM users WHERE username = ? AND is_active = 1",
        (username,)
    )
    user = cursor.fetchone()
    conn.close()
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="کاربر یافت نشد یا غیرفعال است"
        )
    
    user = dict(user)
    
    user_data = {
        'sub': user['username'],
        'id': user['id'],
        'role': user['role'],
        'full_name': user['full_name']
    }
    
    access_token = create_access_token(user_data)
    
    return TokenResponse(access_token=access_token)


@router.post('/logout')
async def logout(current_user: Dict = Depends(get_current_user)):
    """خروج از سیستم (توکن در کلاینت پاک می‌شود)"""
    return {"message": "با موفقیت خارج شدید"}


@router.get('/me', response_model=UserResponse)
async def get_me(current_user: Dict = Depends(get_current_user)):
    """دریافت اطلاعات کاربر جاری"""
    return UserResponse(
        id=current_user['id'],
        username=current_user['username'],
        full_name=current_user['full_name'],
        role=current_user['role'],
        is_active=current_user['is_active'],
        last_login=current_user.get('last_login'),
        created_at=current_user['created_at'],
        updated_at=current_user['updated_at'],
        permissions=current_user.get('permissions', [])
    )


@router.post('/change-password')
async def change_password(
    request: UserChangePassword,
    current_user: Dict = Depends(get_current_user)
):
    """تغییر رمز عبور"""
    conn = get_connection()
    cursor = conn.cursor()
    
    # دریافت رمز فعلی
    cursor.execute(
        "SELECT password FROM users WHERE id = ?",
        (current_user['id'],)
    )
    result = cursor.fetchone()
    
    if not result:
        conn.close()
        raise HTTPException(status_code=404, detail="کاربر یافت نشد")
    
    result = dict(result)
    
    if not verify_password(request.current_password, result['password']):
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="رمز عبور فعلی اشتباه است"
        )
    
    # به‌روزرسانی رمز
    new_hashed = hash_password(request.new_password)
    cursor.execute(
        "UPDATE users SET password = ?, updated_at = ? WHERE id = ?",
        (new_hashed, get_current_jalali_datetime(), current_user['id'])
    )
    conn.commit()
    conn.close()
    
    return {"message": "رمز عبور با موفقیت تغییر کرد"}


# ============================================
# APIهای مدیریت کاربران (فقط مدیر کل)
# ============================================

@router.get('/users', response_model=list[UserResponse])
async def get_users(current_user: Dict = Depends(require_any_permission('user.manage', 'user.permissions'))):
    """دریافت لیست همه کاربران (فقط مدیر کل)"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, username, full_name, role, is_active, last_login, created_at, updated_at FROM users ORDER BY id DESC"
    )
    users = cursor.fetchall()
    conn.close()
    
    result = []
    for user in users:
        # ✅ تبدیل sqlite3.Row به dict
        user_dict = dict(user)
        result.append(UserResponse(
            id=user_dict['id'],
            username=user_dict['username'],
            full_name=user_dict['full_name'],
            role=user_dict['role'],
            is_active=user_dict['is_active'],
            last_login=user_dict.get('last_login'),
            created_at=user_dict['created_at'],
            updated_at=user_dict['updated_at']
        ))
    
    return result


@router.get('/users/{user_id}', response_model=UserResponse)
async def get_users(user_id: int, current_user: Dict = Depends(require_any_permission('user.manage', 'user.permissions'))):
    """دریافت اطلاعات یک کاربر (فقط مدیر کل)"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, username, full_name, role, is_active, last_login, created_at, permissions, updated_at FROM users WHERE id = ?",
        (user_id,)
    )
    user = cursor.fetchone()
    conn.close()
    
    if not user:
        raise HTTPException(status_code=404, detail="کاربر یافت نشد")
    
    user = dict(user)
    
    return UserResponse(
        id=user['id'],
        username=user['username'],
        full_name=user['full_name'],
        role=user['role'],
        is_active=user['is_active'],
        last_login=user.get('last_login'),
        created_at=user['created_at'],
        updated_at=user['updated_at'],
        permissions=parse_permissions(user.get('permissions'))
    )


@router.post('/users', response_model=UserResponse)
async def create_user(
    user_data: UserCreate,
    current_user: Dict = Depends(require_user_manager)
):
    """ایجاد کاربر جدید (فقط مدیر کل)"""
    conn = get_connection()
    cursor = conn.cursor()
    
    # بررسی تکراری نبودن نام کاربری
    cursor.execute("SELECT id FROM users WHERE username = ?", (user_data.username,))
    if cursor.fetchone():
        conn.close()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="نام کاربری قبلاً ثبت شده است"
        )
    
    # هش کردن رمز عبور
    hashed_password = hash_password(user_data.password)
    now = get_current_jalali_datetime()
    
    cursor.execute("""
        INSERT INTO users (username, password, full_name, role, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (
        user_data.username,
        hashed_password,
        user_data.full_name,
        user_data.role,
        True,
        now,
        now
    ))
    
    user_id = cursor.lastrowid
    conn.commit()

    if current_user['role'] != 'admin' and user_data.role == 'admin':
        raise HTTPException(403, "فقط مدیر کل می‌تواند نقش مدیر کل بدهد")
    
    # دریافت اطلاعات کاربر ایجاد شده
    cursor.execute(
        "SELECT id, username, full_name, role, is_active, last_login, created_at, updated_at FROM users WHERE id = ?",
        (user_id,)
    )
    new_user = cursor.fetchone()
    conn.close()
    
    new_user = dict(new_user)
    
    return UserResponse(
        id=new_user['id'],
        username=new_user['username'],
        full_name=new_user['full_name'],
        role=new_user['role'],
        is_active=new_user['is_active'],
        last_login=new_user.get('last_login'),
        created_at=new_user['created_at'],
        updated_at=new_user['updated_at']
    )


@router.put('/users/{user_id}', response_model=UserResponse)
async def update_user(
    user_id: int,
    user_data: UserUpdate,
    current_user: Dict = Depends(require_user_manager)
):
    """ویرایش کاربر (فقط مدیر کل)"""
    conn = get_connection()
    cursor = conn.cursor()
    
    # بررسی وجود کاربر
    cursor.execute("SELECT id, role FROM users WHERE id = ?", (user_id,))
    target = cursor.fetchone()
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="کاربر یافت نشد")

    if current_user['role'] != 'admin':
        if dict(target)['role'] == 'admin':
            conn.close()
            raise HTTPException(403, "فقط مدیر کل می‌تواند کاربران مدیر کل را ویرایش کند")
        if user_data.role == 'admin':
            conn.close()
            raise HTTPException(403, "فقط مدیر کل می‌تواند نقش مدیر کل بدهد")
    
    # ساخت کوئری به‌روزرسانی
    updates = []
    params = []
    
    if user_data.full_name is not None:
        updates.append("full_name = ?")
        params.append(user_data.full_name)
    
    if user_data.role is not None:
        updates.append("role = ?")
        params.append(user_data.role)
    
    if user_data.is_active is not None:
        updates.append("is_active = ?")
        params.append(1 if user_data.is_active else 0)
    
    if updates:
        updates.append("updated_at = ?")
        params.append(get_current_jalali_datetime())
        params.append(user_id)
        
        query = f"UPDATE users SET {', '.join(updates)} WHERE id = ?"
        cursor.execute(query, params)
        conn.commit()
    
    # دریافت اطلاعات به‌روز شده
    cursor.execute(
        "SELECT id, username, full_name, role, is_active, last_login, created_at, updated_at FROM users WHERE id = ?",
        (user_id,)
    )
    updated_user = cursor.fetchone()
    conn.close()
    
    updated_user = dict(updated_user)
    
    return UserResponse(
        id=updated_user['id'],
        username=updated_user['username'],
        full_name=updated_user['full_name'],
        role=updated_user['role'],
        is_active=updated_user['is_active'],
        last_login=updated_user.get('last_login'),
        created_at=updated_user['created_at'],
        updated_at=updated_user['updated_at']
    )


@router.delete('/users/{user_id}')
async def delete_user(
    user_id: int,
    current_user: Dict = Depends(require_user_manager)
):
    """حذف کاربر (فقط مدیر کل)"""
    # جلوگیری از حذف خود کاربر
    if user_id == current_user['id']:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="نمی‌توانید خودتان را حذف کنید"
        )
    
    conn = get_connection()
    cursor = conn.cursor()
    
    cursor.execute("SELECT id, role FROM users WHERE id = ?", (user_id,))
    target = cursor.fetchone()
    if not cursor.fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="کاربر یافت نشد")
    
    if dict(target)['role'] == 'admin' and current_user['role'] != 'admin':
        conn.close()
        raise HTTPException(403, "فقط مدیر کل می‌تواند مدیر کل را حذف کند")
    
    cursor.execute("DELETE FROM users WHERE id = ?", (user_id,))
    conn.commit()
    conn.close()
    
    return {"message": "کاربر با موفقیت حذف شد"}


@router.patch('/users/{user_id}/toggle-active')
async def toggle_user_active(
    user_id: int,
    current_user: Dict = Depends(require_user_manager)
):
    """فعال/غیرفعال کردن کاربر (فقط مدیر کل)"""
    # جلوگیری از غیرفعال کردن خود
    if user_id == current_user['id']:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="نمی‌توانید خودتان را غیرفعال کنید"
        )
    
    conn = get_connection()
    cursor = conn.cursor()
    
    cursor.execute("SELECT id, is_active, role FROM users WHERE id = ?", (user_id,))
    user = cursor.fetchone()
    
    if not user:
        conn.close()
        raise HTTPException(status_code=404, detail="کاربر یافت نشد")
    
    user = dict(user)
    if user['role'] == 'admin' and current_user['role'] != 'admin':
        conn.close()
        raise HTTPException(403, "فقط مدیر کل می‌تواند وضعیت مدیر کل را تغییر دهد")
    
    new_status = 0 if user['is_active'] else 1
    cursor.execute(
        "UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?",
        (new_status, get_current_jalali_datetime(), user_id)
    )
    conn.commit()
    conn.close()
    
    status_text = "فعال" if new_status else "غیرفعال"
    return {"message": f"وضعیت کاربر به {status_text} تغییر کرد", "is_active": bool(new_status)}

@router.get('/permissions')
async def get_permissions_catalog(current_user: Dict = Depends(require_permissions_manager)):
    """کاتالوگ دسترسی‌ها برای ساخت مودال"""
    return {"groups": PERMISSION_GROUPS}


@router.put('/users/{user_id}/permissions')
async def update_user_permissions(
    user_id: int,
    data: PermissionsUpdate,
    current_user: Dict = Depends(require_permissions_manager)
):
    if user_id == current_user['id']:
        raise HTTPException(400, "دسترسی‌های خودتان را نمی‌توانید تغییر دهید")

    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT id, role FROM users WHERE id = ?", (user_id,))
    target = cursor.fetchone()
    if not target:
        conn.close()
        raise HTTPException(404, "کاربر یافت نشد")
    if dict(target)['role'] == 'admin':
        conn.close()
        raise HTTPException(400, "مدیر کل همه دسترسی‌ها را دارد")

    perms = [p for p in data.permissions if p in ALL_PERMISSIONS]
    if current_user['role'] != 'admin':
        perms = [p for p in perms if p not in ADMIN_ONLY_GRANTABLE]

    cursor.execute(
        "UPDATE users SET permissions = ?, updated_at = ? WHERE id = ?",
        (json.dumps(perms), get_current_jalali_datetime(), user_id)
    )
    conn.commit()
    conn.close()
    return {"message": "دسترسی‌ها ذخیره شد", "permissions": perms}