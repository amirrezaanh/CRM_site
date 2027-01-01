# main.py
from datetime import datetime
from typing import List, Optional
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import uvicorn
import os
from pydantic import BaseModel
import jdatetime
from fastapi.middleware.gzip import GZipMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
import json

from auth import auth_router, AuthMiddleware
from auth.dependencies import get_current_user, require_admin, require_manager_or_admin
from auth.permissions import require_permission, has_permission
from auth.hierarchy import build_scope, sql_in, check_customer, check_customer_id
from database import (
    get_connection, init_database, get_all_customers, get_customer_by_id, 
    add_customer, update_customer, delete_customer, get_customers_count, 
    search_customers, update_customer_status, get_customers_by_status, 
    get_funnel_stats, log_activity, get_changes,
    get_calendar_tasks, get_calendar_tasks_today, get_calendar_task,
    save_calendar_task, delete_calendar_task, toggle_calendar_task,
    get_tasks_by_customer, get_all_tasks, get_today_tasks, get_pending_tasks,
    get_task_by_id, create_task, update_task, complete_task, delete_task, get_tasks_stats
)
from tenant_manager import tenant_manager
from auth.utils import hash_password

app = FastAPI(title="CRM API", version="1.0.0")
app.add_middleware(GZipMiddleware, minimum_size=1000)

class CacheControlMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        path = request.url.path
        if path.endswith(('.js', '.css', '.woff2', '.woff', '.png', '.jpg', '.svg', 'ttf')):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response

app.add_middleware(CacheControlMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(
    AuthMiddleware,
    excluded_paths=[
        '/', '/style.css', '/api/auth/login', '/api/auth/refresh', '/api/health',
        '/js/', '/pages/', '/login', '/login.html', '/favicon.ico',
        '/api/auth/forgot-password', '/api/auth/reset-password'
    ]
)

app.include_router(auth_router)

# ============================================
# سرویس‌دهی فایل‌های استاتیک
# ============================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

pages_dir = os.path.join(BASE_DIR, "pages")
if os.path.exists(pages_dir):
    app.mount("/pages", StaticFiles(directory=pages_dir), name="pages")

js_dir = os.path.join(BASE_DIR, "js")
if os.path.exists(js_dir):
    app.mount("/js", StaticFiles(directory=js_dir), name="js")

@app.get("/style.css")
async def get_css():
    css_path = os.path.join(BASE_DIR, "style.css")
    if os.path.exists(css_path):
        return FileResponse(css_path)
    return {"error": "style.css not found"}

@app.get("/")
async def root():
    index_path = os.path.join(BASE_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return {"error": "index.html not found"}

@app.get("/api/logs")
async def get_activity_logs(
    offset: int = 0,
    limit: int = 20,
    current_user: dict = Depends(get_current_user)
):
    # محدود کردن مقادیر ورودی
    offset = max(0, offset)
    limit = max(1, min(limit, 100))

    # دیتابیس اختصاصی مجموعه فعلی
    tenant_db_path = current_user.get('tenant_db_path')

    # دسترسی فقط برای مدیر یا کاربران دارای مجوز مدیریت کاربران
    if (
        current_user.get('role') != 'admin'
        and not has_permission(current_user, 'user.manage')
        and not has_permission(current_user, 'user.permissions')
    ):
        raise HTTPException(
            status_code=403,
            detail="شما اجازه مشاهده لاگ فعالیت‌ها را ندارید"
        )

    conn = get_connection(db_path=tenant_db_path)

    try:
        cursor = conn.cursor()

        cursor.execute("""
            SELECT
                id,
                user_id,
                user_name,
                user_role,
                action_type,
                description,
                ip_address,
                created_at
            FROM activity_logs
            ORDER BY id DESC
            LIMIT ? OFFSET ?
        """, (limit + 1, offset))

        rows = [dict(row) for row in cursor.fetchall()]

        has_more = len(rows) > limit
        rows = rows[:limit]

        for log in rows:
            created_at = log.get('created_at')

            try:
                if created_at:
                    dt = datetime.strptime(
                        created_at,
                        '%Y-%m-%d %H:%M:%S'
                    )
                    log['created_at_jalali'] = str(
                        jdatetime.datetime.fromgregorian(datetime=dt)
                    )
                else:
                    log['created_at_jalali'] = None
            except (ValueError, TypeError):
                log['created_at_jalali'] = created_at

        return {
            "data": rows,
            "has_more": has_more
        }

    finally:
        conn.close()

@app.get("/login")
@app.get("/login.html")
async def login_page():
    """صفحه لاگین"""
    login_path = os.path.join(BASE_DIR, "pages", "login.html")
    if os.path.exists(login_path):
        return FileResponse(login_path)
    return {"error": "login.html not found"}

@app.put("/api/superadmin/tenants/{tenant_id}/status")
async def toggle_tenant_status(tenant_id: int, data: dict, current_user: dict = Depends(get_current_user)):
    if current_user.get('role') != 'superadmin':
        raise HTTPException(status_code=403, detail="فقط سوپر ادمین دسترسی دارد")
    status = data.get('status')
    if not status:
        raise HTTPException(status_code=400, detail="فیلد status الزامی است")
    result = tenant_manager.update_tenant_status(tenant_id, status)
    if not result['success']:
        raise HTTPException(status_code=400, detail=result['message'])
    return result

@app.put("/api/superadmin/tenants/{tenant_id}")
async def edit_tenant(tenant_id: int, data: dict, current_user: dict = Depends(get_current_user)):
    if current_user.get('role') != 'superadmin':
        raise HTTPException(status_code=403, detail="فقط سوپر ادمین دسترسی دارد")
    result = tenant_manager.update_tenant(tenant_id, data.get('name', ''), data.get('slug', ''))
    if not result['success']:
        raise HTTPException(status_code=400, detail=result['message'])
    return result

@app.delete("/api/superadmin/tenants/{tenant_id}")
async def delete_tenant(tenant_id: int, current_user: dict = Depends(get_current_user)):
    if current_user.get('role') != 'superadmin':
        raise HTTPException(status_code=403, detail="فقط سوپر ادمین دسترسی دارد")
    result = tenant_manager.delete_tenant(tenant_id)
    if not result['success']:
        raise HTTPException(status_code=400, detail=result['message'])
    return result

# ============================================
# مدل‌های داده
# ============================================
class CustomerCreate(BaseModel):
    first_name: str
    last_name: str
    phone: str
    national_code: Optional[str] = None
    province: Optional[str] = None
    city: Optional[str] = None
    category: Optional[str] = None
    product: Optional[str] = None
    business: Optional[str] = None
    price: int = 0
    postal_code: Optional[str] = None
    birth_date: Optional[str] = None
    address: Optional[str] = None
    status: str = "جدید"
    representative: Optional[str] = None
    date: Optional[str] = None

class CalendarTask(BaseModel):
    id: int = 0
    title: str
    date: str
    priority: int = 3
    content: str = ""

class StatusUpdate(BaseModel):
    status: str

class PaymentMethod(BaseModel):
    method: str
    amount: int

class InvoiceItem(BaseModel):
    name: str
    qty: int
    price: int
    discount: int = 0
    total: int
    discount_amount: int = 0
    final_price: int

class InvoiceCreate(BaseModel):
    customer_id: int
    invoice_number: str
    date: str
    due_date: str = ""
    visitor: str = ""
    shipping_province: str = ""
    shipping_city: str = ""
    shipping_phone: str = ""
    shipping_address: str = ""
    type: str = "فروش"
    payment_methods: List[PaymentMethod] = []
    payment_type: str = "نقد"
    items: List[InvoiceItem]
    total_items: int = 0
    total_discount: int = 0
    total_price: int = 0

class TaskCreate(BaseModel):
    customer_id: int
    title: str
    type: str
    priority: int = 3
    due_date: str
    reminder: str = ""
    note: str = ""

class TaskUpdate(BaseModel):
    title: str
    type: str
    priority: int = 3
    due_date: str
    reminder: str = ""
    note: str = ""

class InteractionCreate(BaseModel):
    customer_id: int
    type: str
    result: str
    note: str = ""
    date: Optional[str] = None

class TenantCreateRequest(BaseModel):
    name: str
    slug: str
    admin_username: str
    admin_password: str
    admin_full_name: str

# ============================================
# مقداردهی اولیه دیتابیس پیش‌فرض
# ============================================
init_database()

# ============================================
# APIهای عمومی و سلامت
# ============================================
@app.get("/api/health")
async def health_check():
    return {"status": "healthy", "timestamp": str(jdatetime.datetime.now())}

@app.get("/api/admin/test")
async def admin_test(current_user: dict = Depends(require_admin)):
    return {"message": f"سلام {current_user['full_name']}، شما مدیر کل هستید!"}

@app.get("/api/manager/test")
async def manager_test(current_user: dict = Depends(require_manager_or_admin)):
    return {"message": f"سلام {current_user['full_name']}، شما مدیر یا مدیر کل هستید!"}

# ============================================
# APIهای داشبورد
# ============================================
@app.get("/api/dashboard/stats")
async def get_dashboard_stats(current_user: dict = Depends(get_current_user)):
    if current_user.get('role') == 'superadmin':
        raise HTTPException(status_code=403, detail="سوپر ادمین به این داده‌ها دسترسی ندارد")
        
    tenant_db_path = current_user.get('tenant_db_path')
    scope = build_scope(current_user)
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    today = str(jdatetime.date.today())
    cw, cp, iw, ip = "", [], "", []
    if scope is not None:
        ph, v = sql_in(scope['usernames']); cw = f" AND representative IN ({ph})"; cp = v
        ph, v = sql_in(scope['customer_ids']); iw = f" AND customer_id IN ({ph})"; ip = v
        
    def one(q, p):
        r = cursor.execute(q, p).fetchone()
        return r[0] if r and r[0] is not None else 0
        
    res = {
        "total_customers": one(f"SELECT COUNT(*) FROM customers WHERE 1=1{cw}", cp),
        "today_interactions": one(f"SELECT COUNT(*) FROM interactions WHERE date=?{iw}", [today]+ip),
        "active_opportunities": one(f"SELECT COUNT(*) FROM customers WHERE status NOT IN ('فروش موفق','باخت','جدید','تماس اولیه'){cw}", cp),
        "won_opportunities": one(f"SELECT COUNT(*) FROM customers WHERE status='فروش موفق'{cw}", cp),
        "proforma_count": one(f"SELECT COUNT(*) FROM invoices WHERE 1=1{iw}", ip),
        "monthly_sales": one("SELECT COALESCE(SUM(value),0) FROM opportunities WHERE stage='برنده شده'", []),
        "today_calls": one(f"SELECT COUNT(*) FROM interactions WHERE type='تماس' AND date=?{iw}", [today]+ip),
        "total_opportunities_value": one("SELECT COALESCE(SUM(value),0) FROM opportunities WHERE stage NOT IN ('باخته شده')", []),
    }
    conn.close()
    return res

@app.get("/api/dashboard/target")
async def get_dashboard_target(current_user: dict = Depends(get_current_user)):
    if current_user.get('role') == 'superadmin':
        raise HTTPException(status_code=403, detail="سوپر ادمین به این داده‌ها دسترسی ندارد")
        
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT full_name, sales_target, target_date, target_start FROM users WHERE id = ?", (current_user['id'],))
    u = dict(cursor.fetchone())
    target = u.get('sales_target') or 0
    scope = build_scope(current_user)

    def jnum(s):
        if not s: return None
        s = str(s).replace('-', '').replace('/', '')
        return int(s) if s.isdigit() else None

    start_n, end_n = jnum(u.get('target_start')), jnum(u.get('target_date'))
    where, params = " WHERE is_returned = 0 AND is_cancelled = 0", []
    if scope is not None:
        ph, vals = sql_in(scope['customer_ids'])
        where += f" AND customer_id IN ({ph})"; params += vals
    if start_n:
        where += " AND CAST(REPLACE(REPLACE(date,'-',''),'/','') AS INTEGER) >= ?"; params.append(start_n)
    if end_n:
        where += " AND CAST(REPLACE(REPLACE(date,'-',''),'/','') AS INTEGER) <= ?"; params.append(end_n)

    row = cursor.execute(f"SELECT COALESCE(SUM(total_price),0) AS s, COUNT(*) AS c FROM invoices{where}", params).fetchone()
    achieved, count = row['s'] or 0, row['c'] or 0
    conn.close()

    def to_g(s):
        if not s: return None
        p = str(s).replace('-', '/').split('/')
        if len(p) != 3: return None
        try: return jdatetime.date(int(p[0]), int(p[1]), int(p[2])).togregorian()
        except Exception: return None

    today = jdatetime.date.today().togregorian()
    g_start, g_end = to_g(u.get('target_start')), to_g(u.get('target_date'))
    days_total = days_passed = days_left = time_percent = None
    if g_end:
        days_left = (g_end - today).days
        if g_start:
            days_total = max((g_end - g_start).days, 1)
            days_passed = min(max((today - g_start).days, 0), days_total)
            time_percent = round(days_passed * 100 / days_total)

    amount_percent = round(achieved * 100 / target) if target > 0 else 0
    if target > 0 and achieved >= target: st = 'achieved'
    elif days_left is not None and days_left < 0: st = 'expired'
    elif time_percent is not None and amount_percent < time_percent: st = 'behind'
    else: st = 'on_track'

    return {
        "has_target": target > 0, "user_name": u.get('full_name'),
        "target": target, "achieved": achieved, "remaining": max(target - achieved, 0),
        "amount_percent": min(amount_percent, 100), "amount_percent_raw": amount_percent,
        "target_date": u.get('target_date'), "target_start": u.get('target_start'),
        "days_total": days_total, "days_passed": days_passed, "days_left": days_left,
        "time_percent": time_percent, "status": st, "invoice_count": count
    }

@app.get("/api/dashboard/targets/achieved")
async def get_achieved_targets(current_user: dict = Depends(require_admin)):
    if current_user.get('role') == 'superadmin':
        raise HTTPException(status_code=403, detail="این اندپوینت برای مدیران مجموعه‌ها است")

    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT full_name, username, sales_target, target_date, target_start FROM users WHERE sales_target IS NOT NULL AND sales_target > 0")
    users = cursor.fetchall()
    
    result = {"has_any_target": len(users) > 0, "users": []}
    
    for u in users:
        user = dict(u)
        target = int(user.get('sales_target') or 0)
        if target <= 0: continue
            
        username = user.get('username')
        cursor.execute("""
            SELECT COALESCE(SUM(i.total_price), 0) as achieved 
            FROM invoices i 
            INNER JOIN customers c ON i.customer_id = c.id 
            WHERE c.representative = ? AND i.is_returned = 0 AND i.is_cancelled = 0
        """, (username,))
        
        row = cursor.fetchone()
        achieved = int(row['achieved'] or 0)
        
        if achieved >= target:
            result["users"].append({
                "full_name": user.get('full_name') or username,
                "target": target,
                "achieved": achieved,
                "percent": round((achieved * 100) / target) if target > 0 else 0
            })
            
    conn.close()
    return result

# ============================================
# APIهای مشتریان
# ============================================
@app.get("/api/customers")
async def get_customers(page: int = 1, limit: int = 50, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    scope = build_scope(current_user)
    offset = (page - 1) * limit
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    where, params = "", []
    if scope is not None:
        ph, vals = sql_in(scope['usernames']); where = f" WHERE representative IN ({ph})"; params = vals
    cursor.execute(f"SELECT COUNT(*) as count FROM customers{where}", params)
    total = cursor.fetchone()['count']
    cursor.execute(f"SELECT * FROM customers{where} ORDER BY id DESC LIMIT ? OFFSET ?", params + [limit, offset])
    rows = cursor.fetchall()
    conn.close()
    return {"data": [dict(r) for r in rows], "total": total}

@app.get("/api/customers/{customer_id}")
async def get_customer(customer_id: int, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    customer = get_customer_by_id(customer_id, db_path=tenant_db_path)
    if not customer:
        raise HTTPException(status_code=404, detail="مشتری یافت نشد")
    check_customer(build_scope(current_user), customer)
    return customer

@app.get("/api/customers/search")
async def search_customers_api(name: str = None, phone: str = None, product: str = None, date_from: str = None, date_to: str = None, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    results = search_customers(name, phone, product, date_from, date_to, build_scope(current_user), db_path=tenant_db_path)
    return {"results": results}

@app.post("/api/customers")
async def create_customer(customer: CustomerCreate, current_user: dict = Depends(get_current_user), request: Request = None):
    try:
        tenant_db_path = current_user.get('tenant_db_path')
        if not customer.date:
            customer.date = str(jdatetime.date.today())
        data = customer.model_dump()
        data['representative'] = current_user['username']
        
        customer_id = add_customer(data, db_path=tenant_db_path)
        
        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "افزودن مشتری", f"مشتری جدید '{data['first_name']} {data['last_name']}' اضافه شد", ip, db_path=tenant_db_path)
                     
        return {"id": customer_id, "message": "✅ مشتری با موفقیت ثبت شد"}
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.put("/api/customers/{customer_id}")
async def edit_customer(customer_id: int, customer: CustomerCreate, current_user: dict = Depends(require_permission('customer.edit')), request: Request = None):
    try:
        tenant_db_path = current_user.get('tenant_db_path')
        existing = get_customer_by_id(customer_id, db_path=tenant_db_path)
        if not existing:
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        check_customer(build_scope(current_user), existing)

        data = customer.model_dump()
        if current_user['role'] not in ['admin', 'manager']:
            data['representative'] = existing['representative']
        if not has_permission(current_user, 'customer.status'):
            data['status'] = existing['status']
            
        labels = {'first_name': 'نام', 'last_name': 'نام خانوادگی', 'phone': 'تلفن', 'national_code': 'کد ملی', 
                  'province': 'استان', 'city': 'شهر', 'category': 'دسته شغلی', 'business': 'نام فروشگاه', 
                  'postal_code': 'کد پستی', 'status': 'وضعیت', 'representative': 'نماینده', 'address': 'آدرس'}
        changes = get_changes(dict(existing), data, labels=labels)
        
        if changes != "بدون تغییر مشخص":
            ip = request.client.host if request else "Unknown"
            log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                         "ویرایش مشتری", f"مشتری {existing['first_name']} {existing['last_name']} | تغییرات: {changes}", ip, db_path=tenant_db_path)
            
        update_customer(customer_id, data, db_path=tenant_db_path)
        return {"message": "✅ مشتری با موفقیت ویرایش شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/customers/{customer_id}")
async def delete_customer_api(customer_id: int, current_user: dict = Depends(get_current_user), request: Request = None):
    tenant_db_path = current_user.get('tenant_db_path')
    existing = get_customer_by_id(customer_id, db_path=tenant_db_path)
    if not existing:
        raise HTTPException(status_code=404, detail="مشتری یافت نشد")
    check_customer(build_scope(current_user), existing)
    
    ip = request.client.host if request else "Unknown"
    log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                 "حذف مشتری", f"مشتری {existing['first_name']} {existing['last_name']} (کد: {customer_id}) حذف شد", ip, db_path=tenant_db_path)
    
    delete_customer(customer_id, db_path=tenant_db_path)
    return {"message": "✅ مشتری با موفقیت حذف شد"}

# ============================================
# APIهای قیف فروش
# ============================================
@app.get("/api/funnel/customers")
async def api_funnel_customers(status: str = None, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    return get_customers_by_status(status, build_scope(current_user), db_path=tenant_db_path)

@app.get("/api/funnel/stats")
async def api_funnel_stats(current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    return get_funnel_stats(build_scope(current_user), db_path=tenant_db_path)

@app.put("/api/funnel/customer/{customer_id}/status")
async def api_update_status(customer_id: int, data: StatusUpdate, current_user: dict = Depends(get_current_user), request: Request = None):
    try:
        tenant_db_path = current_user.get('tenant_db_path')
        existing = get_customer_by_id(customer_id, db_path=tenant_db_path)
        if not existing:
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        check_customer(build_scope(current_user), existing)

        valid_statuses = ['جدید', 'تماس اولیه', 'نیازسنجی شده', 'پیگیری', 'پیش فاکتور ارسال شده', 'در انتظار پرداخت', 'فروش موفق', 'باخت']
        if data.status not in valid_statuses:
            raise HTTPException(status_code=400, detail=f"وضعیت نامعتبر. مقادیر مجاز: {', '.join(valid_statuses)}")

        if existing['status'] != data.status:
            ip = request.client.host if request else "Unknown"
            log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                         "تغییر وضعیت مشتری", f"وضعیت مشتری {existing['first_name']} {existing['last_name']} از '{existing['status']}' به '{data.status}' تغییر کرد", ip, db_path=tenant_db_path)

        update_customer_status(customer_id, data.status, db_path=tenant_db_path)
        return {"message": "وضعیت با موفقیت به‌روزرسانی شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============================================
# APIهای تقویم
# ============================================
@app.get("/api/calendar/tasks")
async def api_calendar_tasks(year: int, month: int, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    return {"tasks": get_calendar_tasks(current_user['id'], year, month, db_path=tenant_db_path)}

@app.get("/api/calendar/today")
async def api_calendar_today(current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    return {"tasks": get_calendar_tasks_today(current_user['id'], db_path=tenant_db_path)}

@app.get("/api/calendar/task/{task_id}")
async def api_calendar_task(task_id: int, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    task = get_calendar_task(current_user['id'], task_id, db_path=tenant_db_path)
    if not task:
        raise HTTPException(status_code=404, detail="یادداشت یافت نشد")
    return task

@app.post("/api/calendar/task")
async def api_calendar_save(task: CalendarTask, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    task_id = save_calendar_task(current_user['id'], {
        "id": task.id, "title": task.title, "content": task.content,
        "date": task.date, "priority": task.priority
    }, db_path=tenant_db_path)
    if task_id:
        return {"id": task_id, "message": "ذخیره شد"}
    raise HTTPException(status_code=500, detail="خطا در ذخیره")

@app.delete("/api/calendar/task/{task_id}")
async def api_calendar_delete(task_id: int, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    if delete_calendar_task(current_user['id'], task_id, db_path=tenant_db_path):
        return {"message": "حذف شد"}
    raise HTTPException(status_code=404, detail="یادداشت یافت نشد")

@app.patch("/api/calendar/task/{task_id}/toggle")
async def api_calendar_toggle(task_id: int, data: dict, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    is_done = data.get("is_done", False)
    if toggle_calendar_task(current_user['id'], task_id, is_done, db_path=tenant_db_path):
        return {"message": "وضعیت تغییر کرد"}
    raise HTTPException(status_code=404, detail="یادداشت یافت نشد")

# ============================================
# APIهای فاکتور
# ============================================
@app.get("/api/invoices/last-number")
async def get_last_invoice_number(current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT MAX(CAST(invoice_number AS INTEGER)) as last_number FROM invoices")
        result = cursor.fetchone()
        last_number = result['last_number'] if result and result['last_number'] is not None else 0
    except Exception as e:
        print(f"⚠️ خطا در دریافت آخرین شماره: {e}")
        last_number = 0
    finally:
        conn.close()
    return {"last_number": last_number}

@app.get("/api/invoices/delete-all")
async def delete_all_invoices(current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        cursor.execute("DELETE FROM invoice_items")
        cursor.execute("DELETE FROM invoices")
        cursor.execute("DELETE FROM sqlite_sequence WHERE name='invoices'")
        cursor.execute("DELETE FROM sqlite_sequence WHERE name='invoice_items'")
        conn.commit()
        return {"message": "✅ تمام فاکتورها با موفقیت حذف شدند"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.get("/api/invoices")
async def get_invoices(page: int = 1, limit: int = 50, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    scope = build_scope(current_user)
    offset = (page - 1) * limit
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()

    where, params = "", []
    if scope is not None:
        ph, vals = sql_in(scope['customer_ids'])
        where = f" WHERE i.customer_id IN ({ph})"
        params = vals

    cursor.execute(f"SELECT COUNT(*) as count FROM invoices i{where}", params)
    total_count = cursor.fetchone()['count']

    cursor.execute(f'''
        SELECT i.*, c.first_name, c.last_name, (c.first_name || ' ' || c.last_name) as customer_name
        FROM invoices i LEFT JOIN customers c ON i.customer_id = c.id {where}
        ORDER BY i.id DESC LIMIT ? OFFSET ?
    ''', params + [limit, offset])

    results = cursor.fetchall()
    conn.close()
    return {"data": [dict(row) for row in results], "total": total_count}

@app.post("/api/invoices")
async def create_invoice(invoice: InvoiceCreate, current_user: dict = Depends(get_current_user), request: Request = None):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT id FROM customers WHERE id = ?", (invoice.customer_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        check_customer_id(build_scope(current_user), invoice.customer_id)

        cursor.execute("SELECT id FROM invoices WHERE invoice_number = ?", (str(invoice.invoice_number),))
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="شماره فاکتور تکراری است")

        payment_methods_json = json.dumps([p.model_dump() for p in invoice.payment_methods], ensure_ascii=False)

        cursor.execute('''
            INSERT INTO invoices (customer_id, invoice_number, date, due_date, visitor, shipping_province, shipping_city, shipping_phone, shipping_address, type, payment_type, total_items, total_discount, total_price, payment_methods, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (invoice.customer_id, str(invoice.invoice_number), invoice.date, invoice.due_date, invoice.visitor, invoice.shipping_province, invoice.shipping_city, invoice.shipping_phone, invoice.shipping_address, invoice.type, "چند روش", invoice.total_items, invoice.total_discount, invoice.total_price, payment_methods_json, current_user.get('full_name') or current_user.get('username')))
        invoice_id = cursor.lastrowid

        for item in invoice.items:
            cursor.execute('INSERT INTO invoice_items (invoice_id, name, qty, price, discount, total, discount_amount, final_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', 
                          (invoice_id, item.name, item.qty, item.price, item.discount, item.total, item.discount_amount, item.final_price))

        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "افزودن فاکتور", f"فاکتور شماره {invoice.invoice_number} به مبلغ {invoice.total_price} تومان ثبت شد", ip, db_path=tenant_db_path)

        conn.commit()
        return {"id": invoice_id, "invoice_number": str(invoice.invoice_number), "message": "فاکتور با موفقیت ثبت شد"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.get("/api/invoices/{invoice_id}")
async def get_invoice(invoice_id: int, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    cursor.execute('''
        SELECT i.*, c.first_name, c.last_name, (c.first_name || ' ' || c.last_name) as customer_name
        FROM invoices i LEFT JOIN customers c ON i.customer_id = c.id WHERE i.id = ?
    ''', (invoice_id,))
    invoice = cursor.fetchone()
    if not invoice:
        conn.close()
        raise HTTPException(status_code=404, detail="فاکتور یافت نشد")

    invoice = dict(invoice)
    cursor.execute("SELECT * FROM invoice_items WHERE invoice_id = ?", (invoice_id,))
    items = [dict(row) for row in cursor.fetchall()]
    conn.close()

    check_customer_id(build_scope(current_user), invoice['customer_id'])
    invoice["items"] = items
    return invoice

@app.delete("/api/invoices/{invoice_id}")
async def delete_invoice(invoice_id: int, current_user: dict = Depends(get_current_user), request: Request = None):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT id, invoice_number, customer_id FROM invoices WHERE id = ?", (invoice_id,))
        invoice = cursor.fetchone()
        if not invoice:
            raise HTTPException(status_code=404, detail="فاکتور یافت نشد")
        check_customer_id(build_scope(current_user), invoice['customer_id'])

        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "حذف فاکتور", f"فاکتور شماره {invoice['invoice_number']} حذف شد", ip, db_path=tenant_db_path)

        cursor.execute("DELETE FROM invoice_items WHERE invoice_id = ?", (invoice_id,))
        cursor.execute("DELETE FROM invoices WHERE id = ?", (invoice_id,))
        conn.commit()
        return {"message": f"فاکتور شماره {invoice['invoice_number']} با موفقیت حذف شد"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.post("/api/invoices/{invoice_id}/payment")
async def add_payment(invoice_id: int, payment: dict, current_user: dict = Depends(get_current_user), request: Request = None):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        amount = payment.get('amount', 0)
        method = payment.get('method', 'نقد')
        note = payment.get('note', '')
        if amount <= 0:
            raise HTTPException(status_code=400, detail="مبلغ پرداختی باید بزرگتر از صفر باشد")

        cursor.execute("SELECT id, invoice_number, customer_id, total_price, payment_methods, paid_amount FROM invoices WHERE id = ?", (invoice_id,))
        invoice = cursor.fetchone()
        if not invoice:
            raise HTTPException(status_code=404, detail="فاکتور یافت نشد")
        check_customer_id(build_scope(current_user), invoice['customer_id'])

        payment_methods = json.loads(invoice['payment_methods']) if invoice['payment_methods'] else []
        paid_amount = invoice['paid_amount'] or 0
        remaining = invoice['total_price'] - paid_amount
        if amount > remaining:
            raise HTTPException(status_code=400, detail=f"مبلغ پرداختی بیشتر از باقی‌مانده ({remaining} تومان) است")

        payment_methods.append({"method": method, "amount": amount, "note": note, "date": str(jdatetime.date.today())})
        new_paid = paid_amount + amount
        cursor.execute('UPDATE invoices SET payment_methods = ?, paid_amount = ? WHERE id = ?',
                       (json.dumps(payment_methods, ensure_ascii=False), new_paid, invoice_id))
        
        ip = request.client.host if request else "Unknown"
        status_text = "تسویه کامل" if new_paid >= invoice['total_price'] else "تسویه ناقص"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     f"پرداخت فاکتور ({status_text})", f"مبلغ {amount} تومان به فاکتور {invoice['invoice_number']} اضافه شد. روش: {method}", ip, db_path=tenant_db_path)
        
        conn.commit()
        return {"message": "پرداخت با موفقیت ثبت شد"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.post("/api/invoices/{invoice_id}/return")
async def return_invoice(invoice_id: int, data: dict, current_user: dict = Depends(get_current_user), request: Request = None):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        reason = data.get('reason', '')
        note = data.get('note', '')
        if not reason:
            raise HTTPException(status_code=400, detail="دلیل مرجوعی الزامی است")

        cursor.execute("SELECT id, invoice_number, customer_id FROM invoices WHERE id = ?", (invoice_id,))
        invoice = cursor.fetchone()
        if not invoice:
            raise HTTPException(status_code=404, detail="فاکتور یافت نشد")
        check_customer_id(build_scope(current_user), invoice['customer_id'])

        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "مرجوعی فاکتور", f"فاکتور شماره {invoice['invoice_number']} مرجوع شد. دلیل: {reason}", ip, db_path=tenant_db_path)

        cursor.execute('UPDATE invoices SET is_returned = 1, return_reason = ?, return_note = ?, return_date = ? WHERE id = ?', 
                      (reason, note, str(jdatetime.date.today()), invoice_id))
        conn.commit()
        return {"message": f"فاکتور شماره {invoice['invoice_number']} با موفقیت مرجوع شد"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.put("/api/invoices/{invoice_id}")
async def update_invoice(invoice_id: int, invoice: InvoiceCreate, current_user: dict = Depends(get_current_user), request: Request = None):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT id, customer_id, invoice_number, total_price FROM invoices WHERE id = ?", (invoice_id,))
        old_inv = cursor.fetchone()
        if not old_inv:
            raise HTTPException(status_code=404, detail="فاکتور یافت نشد")
        check_customer_id(build_scope(current_user), old_inv['customer_id'])

        cursor.execute("SELECT id FROM invoices WHERE invoice_number = ? AND id != ?", (str(invoice.invoice_number), invoice_id))
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="شماره فاکتور تکراری است")

        payment_methods_json = json.dumps([p.model_dump() for p in invoice.payment_methods], ensure_ascii=False)
        cursor.execute("DELETE FROM invoice_items WHERE invoice_id = ?", (invoice_id,))

        cursor.execute('''
            UPDATE invoices SET customer_id = ?, invoice_number = ?, date = ?, due_date = ?, visitor = ?, shipping_province = ?, shipping_city = ?, shipping_phone = ?, shipping_address = ?, type = ?, payment_type = ?, total_items = ?, total_discount = ?, total_price = ?, payment_methods = ?, created_by = ? WHERE id = ?
        ''', (invoice.customer_id, str(invoice.invoice_number), invoice.date, invoice.due_date, invoice.visitor, invoice.shipping_province, invoice.shipping_city, invoice.shipping_phone, invoice.shipping_address, invoice.type, "چند روش", invoice.total_items, invoice.total_discount, invoice.total_price, payment_methods_json, current_user.get('full_name') or current_user.get('username'), invoice_id))

        for item in invoice.items:
            cursor.execute('INSERT INTO invoice_items (invoice_id, name, qty, price, discount, total, discount_amount, final_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', 
                          (invoice_id, item.name, item.qty, item.price, item.discount, item.total, item.discount_amount, item.final_price))

        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "ویرایش فاکتور", f"فاکتور شماره {old_inv['invoice_number']} ویرایش شد. مبلغ جدید: {invoice.total_price} تومان", ip, db_path=tenant_db_path)

        conn.commit()
        return {"id": invoice_id, "invoice_number": str(invoice.invoice_number), "message": "فاکتور با موفقیت ویرایش شد"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

# ============================================
# APIهای تسک
# ============================================
@app.get("/api/tasks")
async def api_get_tasks(status: str = None, date_from: str = None, date_to: str = None, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    return get_all_tasks(status, date_from, date_to, build_scope(current_user), db_path=tenant_db_path)

@app.get("/api/tasks/today")
async def api_get_today_tasks(current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    return {"tasks": get_today_tasks(build_scope(current_user), db_path=tenant_db_path)}

@app.get("/api/tasks/pending")
async def api_get_pending_tasks(current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    return {"tasks": get_pending_tasks(build_scope(current_user), db_path=tenant_db_path)}

@app.get("/api/tasks/stats")
async def api_get_tasks_stats(current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    return get_tasks_stats(build_scope(current_user), db_path=tenant_db_path)

@app.get("/api/tasks/customer/{customer_id}")
async def api_get_tasks_by_customer(customer_id: int, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    return {"tasks": get_tasks_by_customer(customer_id, build_scope(current_user), db_path=tenant_db_path)}

@app.get("/api/tasks/{task_id}")
async def api_get_task(task_id: int, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    task = get_task_by_id(task_id, build_scope(current_user), db_path=tenant_db_path)
    if not task:
        raise HTTPException(status_code=404, detail="تسک یافت نشد")
    return task

@app.post("/api/tasks")
async def api_create_task(task: TaskCreate, current_user: dict = Depends(get_current_user), request: Request = None):
    try:
        tenant_db_path = current_user.get('tenant_db_path')
        check_customer_id(build_scope(current_user), task.customer_id)
        task_id = create_task(task.model_dump(), db_path=tenant_db_path)
        
        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "افزودن تسک", f"تسک جدید '{task.title}' برای مشتری (کد: {task.customer_id}) ایجاد شد", ip, db_path=tenant_db_path)
                     
        return {"id": task_id, "message": "✅ تسک با موفقیت ایجاد شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.put("/api/tasks/{task_id}")
async def api_update_task(task_id: int, task: TaskUpdate, current_user: dict = Depends(get_current_user), request: Request = None):
    try:
        tenant_db_path = current_user.get('tenant_db_path')
        existing = get_task_by_id(task_id, db_path=tenant_db_path)
        if not existing:
            raise HTTPException(status_code=404, detail="تسک یافت نشد")
        check_customer_id(build_scope(current_user), existing['customer_id'])
        
        labels = {'title': 'عنوان', 'type': 'نوع', 'priority': 'اولویت', 'due_date': 'موعد', 'reminder': 'یادآور', 'note': 'یادداشت'}
        changes = get_changes(dict(existing), task.model_dump(), labels=labels)
        
        if changes != "بدون تغییر مشخص":
            ip = request.client.host if request else "Unknown"
            log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                         "ویرایش تسک", f"تسک '{existing['title']}' ویرایش شد | تغییرات: {changes}", ip, db_path=tenant_db_path)
                         
        update_task(task_id, task.model_dump(), db_path=tenant_db_path)
        return {"message": "✅ تسک با موفقیت ویرایش شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.patch("/api/tasks/{task_id}/complete")
async def api_complete_task(task_id: int, current_user: dict = Depends(get_current_user), request: Request = None):
    try:
        tenant_db_path = current_user.get('tenant_db_path')
        existing = get_task_by_id(task_id, db_path=tenant_db_path)
        if not existing:
            raise HTTPException(status_code=404, detail="تسک یافت نشد")
        check_customer_id(build_scope(current_user), existing['customer_id'])
        
        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "تکمیل تسک", f"تسک '{existing['title']}' به عنوان انجام‌شده علامت‌گذاری شد", ip, db_path=tenant_db_path)
        
        complete_task(task_id, db_path=tenant_db_path)
        return {"message": "✅ تسک با موفقیت انجام شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/tasks/{task_id}")
async def api_delete_task(task_id: int, current_user: dict = Depends(get_current_user), request: Request = None):
    try:
        tenant_db_path = current_user.get('tenant_db_path')
        existing = get_task_by_id(task_id, db_path=tenant_db_path)
        if not existing:
            raise HTTPException(status_code=404, detail="تسک یافت نشد")
        check_customer_id(build_scope(current_user), existing['customer_id'])
        
        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "حذف تسک", f"تسک '{existing['title']}' حذف شد", ip, db_path=tenant_db_path)
                     
        delete_task(task_id, db_path=tenant_db_path)
        return {"message": "✅ تسک با موفقیت حذف شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============================================
# APIهای تعاملات
# ============================================
@app.post("/api/interactions")
async def create_interaction(interaction: InteractionCreate, current_user: dict = Depends(get_current_user), request: Request = None):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT first_name, last_name FROM customers WHERE id = ?", (interaction.customer_id,))
        cust = cursor.fetchone()
        if not cust:
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        check_customer_id(build_scope(current_user), interaction.customer_id)

        date_value = interaction.date or str(jdatetime.date.today())
        date_value = str(date_value).replace('/', '-')

        cursor.execute('INSERT INTO interactions (customer_id, type, date, description, result) VALUES (?, ?, ?, ?, ?)',
                       (interaction.customer_id, interaction.type, date_value, interaction.note, interaction.result))
        interaction_id = cursor.lastrowid
        
        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "ثبت تعامل", f"تعامل '{interaction.type}' با نتیجه '{interaction.result}' برای مشتری {cust['first_name']} {cust['last_name']} ثبت شد", ip, db_path=tenant_db_path)
                     
        conn.commit()
        return {"id": interaction_id, "message": "تعامل با موفقیت ثبت شد"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.get("/api/interactions/customer/{customer_id}")
async def get_customer_interactions(customer_id: int, current_user: dict = Depends(get_current_user)):
    tenant_db_path = current_user.get('tenant_db_path')
    check_customer_id(build_scope(current_user), customer_id)
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    cursor.execute('SELECT * FROM interactions WHERE customer_id = ? ORDER BY id DESC', (customer_id,))
    results = cursor.fetchall()
    conn.close()
    return [dict(row) for row in results]

@app.delete("/api/interactions/{interaction_id}")
async def delete_interaction(interaction_id: int, current_user: dict = Depends(get_current_user), request: Request = None):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT id, customer_id FROM interactions WHERE id = ?", (interaction_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="تعامل یافت نشد")
        check_customer_id(build_scope(current_user), row['customer_id'])

        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "حذف تعامل", f"تعامل با شناسه {interaction_id} حذف شد", ip, db_path=tenant_db_path)

        cursor.execute("DELETE FROM interactions WHERE id = ?", (interaction_id,))
        conn.commit()
        return {"message": "تعامل با موفقیت حذف شد"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.delete("/api/interactions/customer/{customer_id}/clear")
async def clear_customer_interactions(customer_id: int, current_user: dict = Depends(get_current_user), request: Request = None):
    tenant_db_path = current_user.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    try:
        cursor.execute("SELECT first_name, last_name FROM customers WHERE id = ?", (customer_id,))
        cust = cursor.fetchone()
        if not cust:
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        check_customer_id(build_scope(current_user), customer_id)

        ip = request.client.host if request else "Unknown"
        log_activity(current_user['id'], current_user['full_name'], current_user['role'], 
                     "پاک‌سازی تعاملات", f"تمامی تعاملات مشتری {cust['first_name']} {cust['last_name']} حذف شد", ip, db_path=tenant_db_path)

        cursor.execute("DELETE FROM interactions WHERE customer_id = ?", (customer_id,))
        conn.commit()
        return {"message": "تمامی تعاملات با موفقیت حذف شدند"}
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

# ============================================
# APIهای مدیریت سوپر ادمین (Multi-Tenant)
# ============================================
@app.get("/api/superadmin/tenants")
async def get_all_tenants(current_user: dict = Depends(get_current_user)):
    if current_user.get('role') != 'superadmin':
        raise HTTPException(status_code=403, detail="فقط سوپر ادمین دسترسی دارد")
    return tenant_manager.get_all_tenants()

@app.get("/api/superadmin/tenants/{tenant_id}/users")
async def get_tenant_users(
    tenant_id: int,
    current_user: dict = Depends(get_current_user)
):
    if current_user.get('role') != 'superadmin':
        raise HTTPException(status_code=403, detail="فقط سوپر ادمین دسترسی دارد")

    master_conn = get_connection(tenant_manager.master_db_path)

    try:
        cursor = master_conn.cursor()
        cursor.execute(
            "SELECT db_path FROM tenants WHERE id = ?",
            (tenant_id,)
        )
        tenant = cursor.fetchone()

        if not tenant:
            raise HTTPException(status_code=404, detail="مجموعه یافت نشد")

        tenant_db_path = tenant['db_path']

    finally:
        master_conn.close()

    conn = get_connection(tenant_db_path)

    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, username, full_name, role, is_active, created_at
            FROM users
            ORDER BY id ASC
        """)

        return [dict(row) for row in cursor.fetchall()]

    finally:
        conn.close()


@app.put("/api/superadmin/tenants/{tenant_id}/users/{user_id}")
async def update_tenant_user(
    tenant_id: int,
    user_id: int,
    data: dict,
    current_user: dict = Depends(get_current_user)
):
    if current_user.get('role') != 'superadmin':
        raise HTTPException(status_code=403, detail="فقط سوپر ادمین دسترسی دارد")

    username = str(data.get('username', '')).strip()
    full_name = str(data.get('full_name', '')).strip()
    password = str(data.get('password', '')).strip()

    if not username:
        raise HTTPException(status_code=400, detail="نام کاربری الزامی است")

    if password and len(password) < 6:
        raise HTTPException(status_code=400, detail="رمز عبور باید حداقل ۶ کاراکتر باشد")

    master_conn = get_connection(tenant_manager.master_db_path)

    try:
        cursor = master_conn.cursor()
        cursor.execute(
            "SELECT db_path FROM tenants WHERE id = ?",
            (tenant_id,)
        )
        tenant = cursor.fetchone()

        if not tenant:
            raise HTTPException(status_code=404, detail="مجموعه یافت نشد")

        tenant_db_path = tenant['db_path']

    finally:
        master_conn.close()

    conn = get_connection(tenant_db_path)

    try:
        cursor = conn.cursor()

        cursor.execute(
            "SELECT id FROM users WHERE id = ?",
            (user_id,)
        )
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="کاربر یافت نشد")

        cursor.execute(
            "SELECT id FROM users WHERE username = ? AND id != ?",
            (username, user_id)
        )
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="این نام کاربری قبلاً استفاده شده است")

        if password:
            cursor.execute("""
                UPDATE users
                SET username = ?, full_name = ?, password = ?, updated_at = ?
                WHERE id = ?
            """, (
                username,
                full_name,
                hash_password(password),
                str(jdatetime.datetime.now()),
                user_id
            ))
        else:
            cursor.execute("""
                UPDATE users
                SET username = ?, full_name = ?, updated_at = ?
                WHERE id = ?
            """, (
                username,
                full_name,
                str(jdatetime.datetime.now()),
                user_id
            ))

        conn.commit()

        return {"success": True, "message": "اطلاعات کاربر با موفقیت به‌روزرسانی شد"}

    finally:
        conn.close()

@app.post("/api/superadmin/tenants")
async def create_new_tenant(data: TenantCreateRequest, current_user: dict = Depends(get_current_user)):
    if current_user.get('role') != 'superadmin':
        raise HTTPException(status_code=403, detail="فقط سوپر ادمین دسترسی دارد")
    
    result = tenant_manager.create_tenant(
        name=data.name,
        slug=data.slug,
        admin_username=data.admin_username,
        admin_password=data.admin_password,
        admin_full_name=data.admin_full_name
    )
    
    if not result['success']:
        raise HTTPException(status_code=400, detail=result['message'])
    return result

# ============================================
# اجرا
# ============================================
if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="127.0.0.1",
        port=8000,
        reload=True
    )