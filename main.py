# main.py
from typing import List
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import uvicorn
import os
from pydantic import BaseModel
import jdatetime
from fastapi.middleware.gzip import GZipMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from pydantic import BaseModel, Field
import json
from auth import auth_router, AuthMiddleware
from auth.dependencies import get_current_user, require_admin, require_manager_or_admin
from auth.permissions import require_permission, has_permission

app = FastAPI(title="CRM API", version="1.0.0")
app.add_middleware(GZipMiddleware, minimum_size=1000) # فشرده‌سازی پاسخ‌های بالای 1KB

class CacheControlMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        path = request.url.path
        if path.endswith(('.js', '.css', '.woff2', '.woff', '.png', '.jpg', '.svg', 'ttf')):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response

app.add_middleware(CacheControlMiddleware)


# CORS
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
        '/',
        '/style.css',
        '/api/auth/login',
        '/api/auth/refresh',
        '/api/health',
        '/js/',
        '/pages/',
        '/login',
        '/login.html',
        '/favicon.ico',
        '/api/auth/forgot-password',
        '/api/auth/reset-password'
    ]
)

app.include_router(auth_router)

# ============================================
# سرویس‌دهی فایل‌های استاتیک
# ============================================

# ✅ مسیرهای درست
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# سرویس دهی پوشه pages
pages_dir = os.path.join(BASE_DIR, "pages")
if os.path.exists(pages_dir):
    app.mount("/pages", StaticFiles(directory=pages_dir), name="pages")

# سرویس دهی پوشه js
js_dir = os.path.join(BASE_DIR, "js")
if os.path.exists(js_dir):
    app.mount("/js", StaticFiles(directory=js_dir), name="js")

# ✅ سرویس دهی فایل style.css در ریشه
@app.get("/style.css")
async def get_css():
    css_path = os.path.join(BASE_DIR, "style.css")
    if os.path.exists(css_path):
        return FileResponse(css_path)
    return {"error": "style.css not found"}

# ============================================
# صفحه اصلی
# ============================================

@app.get("/")
async def root():
    index_path = os.path.join(BASE_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return {"error": "index.html not found"}

# ============================================
# مدل داده برای مشتری
# ============================================

class CustomerCreate(BaseModel):
    first_name: str
    last_name: str
    phone: str
    national_code: str = None
    province: str = None
    city: str = None
    category: str = None
    product: str = None
    business: str = None
    price: int = 0
    postal_code: str = None
    birth_date: str = None
    address: str = None
    status: str = "جدید"
    representative: str = None
    date: str = None

# ============================================
# APIها
# ============================================

from database import (
    get_connection, init_database, get_all_customers,
    get_customer_by_id, add_customer, update_customer,
    delete_customer, get_customers_count, search_customers,
    update_customer_status, get_customers_by_status, get_funnel_stats
)

# مقداردهی اولیه دیتابیس
init_database()


@app.get("/api/health")
async def health_check():
    return {"status": "healthy", "timestamp": str(jdatetime.datetime.now())}

@app.get("/api/dashboard/stats")
async def get_dashboard_stats():
    conn = get_connection()
    cursor = conn.cursor()
    
    # 1. تعداد کل مشتریان
    cursor.execute("SELECT COUNT(*) as count FROM customers")
    result = cursor.fetchone()
    total_customers = result['count'] if result else 0
    
    # 2. تعداد تعاملات امروز (از جدول interactions)
    today = str(jdatetime.date.today())
    cursor.execute("SELECT COUNT(*) as count FROM interactions WHERE date = ?", (today,))
    result = cursor.fetchone()
    today_interactions = result['count'] if result else 0
    
    # 3. فرصت‌های فعال (مشتریانی که نه فروش موفق هستند و نه باخت)
    cursor.execute("""
        SELECT COUNT(*) as count 
        FROM customers 
        WHERE status NOT IN ('فروش موفق', 'باخت', 'جدید', 'تماس اولیه')
    """)
    result = cursor.fetchone()
    active_opportunities = result['count'] if result else 0
    
    # ✅ 4. فروش موفق (از جدول customers)
    cursor.execute("SELECT COUNT(*) as count FROM customers WHERE status = 'فروش موفق'")
    result = cursor.fetchone()
    won_opportunities = result['count'] if result else 0
    
    # ✅ 5. تعداد فاکتورها (از جدول invoices)
    cursor.execute("SELECT COUNT(*) as count FROM invoices")
    result = cursor.fetchone()
    proforma_count = result['count'] if result else 0
    
    # 6. فروش ماه (از جدول opportunities - یا می‌توانی از customers با price استفاده کنی)
    cursor.execute("SELECT COALESCE(SUM(value), 0) as total FROM opportunities WHERE stage = 'برنده شده'")
    result = cursor.fetchone()
    monthly_sales = result['total'] if result else 0
    
    # 7. تماس‌های امروز
    cursor.execute("SELECT COUNT(*) as count FROM interactions WHERE type = 'تماس' AND date = ?", (today,))
    result = cursor.fetchone()
    today_calls = result['count'] if result else 0
    
    # 8. ارزش کل فرصت‌ها
    cursor.execute("SELECT COALESCE(SUM(value), 0) as total FROM opportunities WHERE stage NOT IN ('باخته شده')")
    result = cursor.fetchone()
    total_opportunities_value = result['total'] if result else 0
    
    conn.close()
    
    return {
        "total_customers": total_customers,
        "today_interactions": today_interactions,
        "active_opportunities": active_opportunities,
        "won_opportunities": won_opportunities,        # ✅ از customers
        "proforma_count": proforma_count,              # ✅ از invoices
        "monthly_sales": monthly_sales,
        "today_calls": today_calls,
        "total_opportunities_value": total_opportunities_value
    }

@app.get("/api/customers")
async def get_customers(page: int = 1, limit: int = 50):
    """دریافت لیست مشتریان با صفحه‌بندی سمت سرور"""
    offset = (page - 1) * limit
    conn = get_connection()
    cursor = conn.cursor()
    
    # دریافت تعداد کل برای محاسبه صفحات در فرانت‌اند
    cursor.execute("SELECT COUNT(*) as count FROM customers")
    total_count = cursor.fetchone()['count']
    
    # دریافت فقط داده‌های صفحه جاری
    cursor.execute("SELECT * FROM customers ORDER BY id DESC LIMIT ? OFFSET ?", (limit, offset))
    results = cursor.fetchall()
    conn.close()
    
    return {
        "data": [dict(row) for row in results],
        "total": total_count
    }

@app.get("/api/customers/{customer_id}")
async def get_customer(customer_id: int):
    customer = get_customer_by_id(customer_id)
    if not customer:
        raise HTTPException(status_code=404, detail="مشتری یافت نشد")
    return customer

@app.get("/api/customers/search")
async def search_customers_api(
    name: str = None, 
    phone: str = None, 
    product: str = None,
    date_from: str = None,
    date_to: str = None
    ):
    results = search_customers(name, phone, product, date_from, date_to)
    return {"results": results}

@app.post("/api/customers")
async def create_customer(customer: CustomerCreate):
    try:
        if not customer.date:
            customer.date = str(jdatetime.date.today())
        
        if not customer.representative:
            customer.representative = "admin"
        
        data = customer.model_dump()
        customer_id = add_customer(data)
        
        return {
            "id": customer_id,
            "message": "✅ مشتری با موفقیت ثبت شد"
        }
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.put("/api/customers/{customer_id}")
async def edit_customer(
    customer_id: int,
    customer: CustomerCreate,
    current_user: dict = Depends(require_permission('customer.edit'))
):
    try:
        existing = get_customer_by_id(customer_id)
        if not existing:
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")

        data = customer.model_dump()
        # ✅ بدون دسترسی «تغییر وضعیت مشتری»، وضعیت قبلی حفظ می‌شود
        if not has_permission(current_user, 'customer.status'):
            data['status'] = existing['status']
        update_customer(customer_id, data)

        return {"message": "✅ مشتری با موفقیت ویرایش شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/customers/{customer_id}")
async def delete_customer_api(customer_id: int):
    existing = get_customer_by_id(customer_id)
    if not existing:
        raise HTTPException(status_code=404, detail="مشتری یافت نشد")
    
    delete_customer(customer_id)
    return {"message": "✅ مشتری با موفقیت حذف شد"}


from database import (
    get_calendar_tasks, get_calendar_tasks_today, get_calendar_task,
    save_calendar_task, delete_calendar_task, toggle_calendar_task
)

class CalendarTask(BaseModel):
    id: int = 0
    title: str
    date: str
    priority: int = 3
    content: str = ""

class StatusUpdate(BaseModel):
    status: str

@app.get("/api/calendar/tasks")
async def api_calendar_tasks(year: int, month: int):
    user_id = 1
    return {"tasks": get_calendar_tasks(user_id, year, month)}

@app.get("/api/calendar/today")
async def api_calendar_today():
    user_id = 1
    return {"tasks": get_calendar_tasks_today(user_id)}

@app.get("/api/calendar/task/{task_id}")
async def api_calendar_task(task_id: int):
    user_id = 1
    task = get_calendar_task(user_id, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="یادداشت یافت نشد")
    return task

@app.post("/api/calendar/task")
async def api_calendar_save(task: CalendarTask):
    user_id = 1
    task_id = save_calendar_task(user_id, {
        "id": task.id,
        "title": task.title,
        "content": task.content,
        "date": task.date,
        "priority": task.priority
    })
    if task_id:
        return {"id": task_id, "message": "ذخیره شد"}
    raise HTTPException(status_code=500, detail="خطا در ذخیره")

@app.delete("/api/calendar/task/{task_id}")
async def api_calendar_delete(task_id: int):
    user_id = 1
    if delete_calendar_task(user_id, task_id):
        return {"message": "حذف شد"}
    raise HTTPException(status_code=404, detail="یادداشت یافت نشد")

@app.patch("/api/calendar/task/{task_id}/toggle")
async def api_calendar_toggle(task_id: int, data: dict):
    user_id = 1
    is_done = data.get("is_done", False)
    if toggle_calendar_task(user_id, task_id, is_done):
        return {"message": "وضعیت تغییر کرد"}
    raise HTTPException(status_code=404, detail="یادداشت یافت نشد")

# ============================================
# APIهای قیف فروش
# ============================================

@app.get("/api/funnel/customers")
async def api_funnel_customers(status: str = None):
    """دریافت مشتریان بر اساس وضعیت"""
    return get_customers_by_status(status)

@app.get("/api/funnel/stats")
async def api_funnel_stats():
    """دریافت آمار قیف فروش"""
    return get_funnel_stats()

@app.put("/api/funnel/customer/{customer_id}/status")
async def api_update_status(customer_id: int, data: StatusUpdate):
    """به‌روزرسانی وضعیت مشتری در قیف فروش"""
    try:
        existing = get_customer_by_id(customer_id)
        if not existing:
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        
        valid_statuses = ['جدید', 'تماس اولیه', 'نیازسنجی شده', 'پیگیری', 'پیش فاکتور ارسال شده', 'در انتظار پرداخت', 'فروش موفق', 'باخت']
        if data.status not in valid_statuses:
            raise HTTPException(status_code=400, detail=f"وضعیت نامعتبر. مقادیر مجاز: {', '.join(valid_statuses)}")
        
        update_customer_status(customer_id, data.status)
        return {"message": "وضعیت با موفقیت به‌روزرسانی شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))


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

# ============================================
# مدل داده فاکتور
# ============================================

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

# ============================================
# APIهای فاکتور
# ============================================

# ✅ 1. مسیرهای خاص (بدون پارامتر متغیر) - اول
@app.get("/api/invoices/last-number")
async def get_last_invoice_number():
    """دریافت آخرین شماره فاکتور ثبت شده"""
    conn = get_connection()
    cursor = conn.cursor()
    
    try:
        cursor.execute("SELECT MAX(CAST(invoice_number AS INTEGER)) as last_number FROM invoices")
        result = cursor.fetchone()
        last_number = result['last_number'] if result and result['last_number'] is not None else 0
        print(f"📊 آخرین شماره فاکتور: {last_number}")
    except Exception as e:
        print(f"⚠️ خطا در دریافت آخرین شماره: {e}")
        last_number = 0
    finally:
        conn.close()
    
    return {"last_number": last_number}


@app.get("/api/invoices/delete-all")
async def delete_all_invoices():
    """حذف تمام فاکتورها و آیتم‌های آنها"""
    conn = get_connection()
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
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@app.get("/api/invoices")
async def get_invoices(page: int = 1, limit: int = 50):
    """دریافت لیست فاکتورها با صفحه‌بندی"""
    offset = (page - 1) * limit
    conn = get_connection()
    cursor = conn.cursor()
    
    cursor.execute("SELECT COUNT(*) as count FROM invoices")
    total_count = cursor.fetchone()['count']
    
    cursor.execute('''
        SELECT i.*, 
               c.first_name, 
               c.last_name,
               (c.first_name || ' ' || c.last_name) as customer_name
        FROM invoices i
        LEFT JOIN customers c ON i.customer_id = c.id
        ORDER BY i.id DESC
        LIMIT ? OFFSET ?
    ''', (limit, offset))
    
    results = cursor.fetchall()
    conn.close()
    
    return {
        "data": [dict(row) for row in results],
        "total": total_count
    }


@app.post("/api/invoices")
async def create_invoice(invoice: InvoiceCreate):
    """ثبت فاکتور جدید"""
    conn = get_connection()
    cursor = conn.cursor()
    
    try:
        # بررسی وجود مشتری
        cursor.execute("SELECT id FROM customers WHERE id = ?", (invoice.customer_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        
        # بررسی تکراری نبودن شماره فاکتور
        cursor.execute("SELECT id FROM invoices WHERE invoice_number = ?", (str(invoice.invoice_number),))
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="شماره فاکتور تکراری است")
        
        # تبدیل payment_methods به JSON برای ذخیره
        payment_methods_json = json.dumps([p.model_dump() for p in invoice.payment_methods], ensure_ascii=False)
        
        # ✅ درج فاکتور با ستون due_date
        cursor.execute('''
            INSERT INTO invoices (
                customer_id, invoice_number, date, due_date, visitor,
                shipping_province, shipping_city, shipping_phone, shipping_address,
                type, payment_type, total_items, total_discount, total_price,
                payment_methods
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            invoice.customer_id, 
            str(invoice.invoice_number),
            invoice.date,
            invoice.due_date,  # ✅ اینجا درست قرار گرفته
            invoice.visitor,
            invoice.shipping_province, 
            invoice.shipping_city, 
            invoice.shipping_phone,
            invoice.shipping_address, 
            invoice.type, 
            "چند روش",
            invoice.total_items, 
            invoice.total_discount, 
            invoice.total_price,
            payment_methods_json
        ))
        
        invoice_id = cursor.lastrowid
        
        # درج آیتم‌ها
        for item in invoice.items:
            cursor.execute('''
                INSERT INTO invoice_items (
                    invoice_id, name, qty, price, discount,
                    total, discount_amount, final_price
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                invoice_id, item.name, item.qty, item.price, item.discount,
                item.total, item.discount_amount, item.final_price
            ))
        
        conn.commit()
        return {"id": invoice_id, "invoice_number": str(invoice.invoice_number), "message": "فاکتور با موفقیت ثبت شد"}
        
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


# ✅ 2. سپس مسیرهای با پارامتر متغیر
@app.get("/api/invoices/{invoice_id}")
async def get_invoice(invoice_id: int):
    """دریافت فاکتور با آیتم‌های آن"""
    conn = get_connection()
    cursor = conn.cursor()
    
    cursor.execute('''
        SELECT i.*, 
               c.first_name, 
               c.last_name,
               (c.first_name || ' ' || c.last_name) as customer_name
        FROM invoices i
        LEFT JOIN customers c ON i.customer_id = c.id
        WHERE i.id = ?
    ''', (invoice_id,))
    
    invoice = cursor.fetchone()
    if not invoice:
        conn.close()
        raise HTTPException(status_code=404, detail="فاکتور یافت نشد")
    
    cursor.execute("SELECT * FROM invoice_items WHERE invoice_id = ?", (invoice_id,))
    items = cursor.fetchall()
    
    conn.close()
    
    result = dict(invoice)
    result["items"] = [dict(row) for row in items]
    return result


@app.delete("/api/invoices/{invoice_id}")
async def delete_invoice(invoice_id: int):
    """حذف یک فاکتور و آیتم‌های آن"""
    conn = get_connection()
    cursor = conn.cursor()
    
    try:
        cursor.execute("SELECT id, invoice_number FROM invoices WHERE id = ?", (invoice_id,))
        invoice = cursor.fetchone()
        if not invoice:
            raise HTTPException(status_code=404, detail="فاکتور یافت نشد")
        
        cursor.execute("DELETE FROM invoice_items WHERE invoice_id = ?", (invoice_id,))
        cursor.execute("DELETE FROM invoices WHERE id = ?", (invoice_id,))
        
        conn.commit()
        return {"message": f"فاکتور شماره {invoice['invoice_number']} با موفقیت حذف شد"}
        
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@app.post("/api/invoices/{invoice_id}/payment")
async def add_payment(invoice_id: int, payment: dict):
    """ثبت پرداخت برای فاکتور"""
    conn = get_connection()
    cursor = conn.cursor()
    
    try:
        amount = payment.get('amount', 0)
        method = payment.get('method', 'نقد')
        note = payment.get('note', '')
        
        if amount <= 0:
            raise HTTPException(status_code=400, detail="مبلغ پرداختی باید بزرگتر از صفر باشد")
        
        # دریافت فاکتور
        cursor.execute("SELECT id, invoice_number, total_price, payment_methods, paid_amount FROM invoices WHERE id = ?", (invoice_id,))
        invoice = cursor.fetchone()
        if not invoice:
            raise HTTPException(status_code=404, detail="فاکتور یافت نشد")
        
        # محاسبه مبلغ پرداخت شده قبلی
        payment_methods = json.loads(invoice['payment_methods']) if invoice['payment_methods'] else []
        paid_amount = invoice['paid_amount'] or 0
        
        remaining = invoice['total_price'] - paid_amount
        if amount > remaining:
            raise HTTPException(status_code=400, detail=f"مبلغ پرداختی بیشتر از باقی‌مانده ({remaining} تومان) است")
        
        # اضافه کردن پرداخت جدید
        payment_methods.append({"method": method, "amount": amount, "note": note, "date": str(jdatetime.date.today())})
        payment_methods_json = json.dumps(payment_methods, ensure_ascii=False)
        new_paid_amount = paid_amount + amount
        
        cursor.execute('''
            UPDATE invoices 
            SET payment_methods = ?, paid_amount = ?
            WHERE id = ?
        ''', (payment_methods_json, new_paid_amount, invoice_id))
        
        conn.commit()
        return {"message": "پرداخت با موفقیت ثبت شد"}
        
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@app.post("/api/invoices/{invoice_id}/return")
async def return_invoice(invoice_id: int, data: dict):
    """ثبت مرجوعی فاکتور"""
    conn = get_connection()
    cursor = conn.cursor()
    
    try:
        reason = data.get('reason', '')
        note = data.get('note', '')
        
        if not reason:
            raise HTTPException(status_code=400, detail="دلیل مرجوعی الزامی است")
        
        # بررسی وجود فاکتور
        cursor.execute("SELECT id, invoice_number FROM invoices WHERE id = ?", (invoice_id,))
        invoice = cursor.fetchone()
        if not invoice:
            raise HTTPException(status_code=404, detail="فاکتور یافت نشد")
        
        # به‌روزرسانی فاکتور به عنوان مرجوعی
        cursor.execute('''
            UPDATE invoices 
            SET is_returned = 1, 
                return_reason = ?,
                return_note = ?,
                return_date = ?
            WHERE id = ?
        ''', (reason, note, str(jdatetime.date.today()), invoice_id))
        
        conn.commit()
        return {"message": f"فاکتور شماره {invoice['invoice_number']} با موفقیت مرجوع شد"}
        
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

# ============================================
# ویرایش فاکتور
# ============================================
@app.put("/api/invoices/{invoice_id}")
async def update_invoice(invoice_id: int, invoice: InvoiceCreate):
    """ویرایش فاکتور موجود"""
    conn = get_connection()
    cursor = conn.cursor()
    
    try:
        # بررسی وجود فاکتور
        cursor.execute("SELECT id FROM invoices WHERE id = ?", (invoice_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="فاکتور یافت نشد")
        
        # بررسی وجود مشتری
        cursor.execute("SELECT id FROM customers WHERE id = ?", (invoice.customer_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        
        # بررسی تکراری نبودن شماره فاکتور (به جز خودش)
        cursor.execute("SELECT id FROM invoices WHERE invoice_number = ? AND id != ?", (str(invoice.invoice_number), invoice_id))
        if cursor.fetchone():
            raise HTTPException(status_code=400, detail="شماره فاکتور تکراری است")
        
        # تبدیل payment_methods به JSON برای ذخیره
        payment_methods_json = json.dumps([p.model_dump() for p in invoice.payment_methods], ensure_ascii=False)
        
        # ✅ حذف آیتم‌های قدیمی
        cursor.execute("DELETE FROM invoice_items WHERE invoice_id = ?", (invoice_id,))
        
        # ✅ بروزرسانی فاکتور
        cursor.execute('''
            UPDATE invoices SET
                customer_id = ?,
                invoice_number = ?,
                date = ?,
                due_date = ?,
                visitor = ?,
                shipping_province = ?,
                shipping_city = ?,
                shipping_phone = ?,
                shipping_address = ?,
                type = ?,
                payment_type = ?,
                total_items = ?,
                total_discount = ?,
                total_price = ?,
                payment_methods = ?
            WHERE id = ?
        ''', (
            invoice.customer_id,
            str(invoice.invoice_number),
            invoice.date,
            invoice.due_date,
            invoice.visitor,
            invoice.shipping_province,
            invoice.shipping_city,
            invoice.shipping_phone,
            invoice.shipping_address,
            invoice.type,
            "چند روش",
            invoice.total_items,
            invoice.total_discount,
            invoice.total_price,
            payment_methods_json,
            invoice_id
        ))
        
        # درج آیتم‌های جدید
        for item in invoice.items:
            cursor.execute('''
                INSERT INTO invoice_items (
                    invoice_id, name, qty, price, discount,
                    total, discount_amount, final_price
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                invoice_id, item.name, item.qty, item.price, item.discount,
                item.total, item.discount_amount, item.final_price
            ))
        
        conn.commit()
        return {"id": invoice_id, "invoice_number": str(invoice.invoice_number), "message": "فاکتور با موفقیت ویرایش شد"}
        
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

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

# ============================================
# APIهای تسک
# ============================================

from database import (
    get_tasks_by_customer, get_all_tasks, get_today_tasks,
    get_pending_tasks, get_task_by_id, create_task,
    update_task, complete_task, delete_task, get_tasks_stats
)

@app.get("/api/tasks")
async def api_get_tasks(status: str = None, date_from: str = None, date_to: str = None):
    """دریافت همه تسک‌ها با فیلتر"""
    return get_all_tasks(status, date_from, date_to)

@app.get("/api/tasks/today")
async def api_get_today_tasks():
    """دریافت تسک‌های امروز"""
    return {"tasks": get_today_tasks()}

@app.get("/api/tasks/pending")
async def api_get_pending_tasks():
    """دریافت تسک‌های در انتظار"""
    return {"tasks": get_pending_tasks()}

@app.get("/api/tasks/stats")
async def api_get_tasks_stats():
    """دریافت آمار تسک‌ها"""
    return get_tasks_stats()

@app.get("/api/tasks/customer/{customer_id}")
async def api_get_tasks_by_customer(customer_id: int):
    """دریافت تسک‌های یک مشتری"""
    return {"tasks": get_tasks_by_customer(customer_id)}

@app.get("/api/tasks/{task_id}")
async def api_get_task(task_id: int):
    """دریافت یک تسک با آیدی"""
    task = get_task_by_id(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="تسک یافت نشد")
    return task

@app.post("/api/tasks")
async def api_create_task(task: TaskCreate):
    """ایجاد تسک جدید"""
    try:
        task_id = create_task(task.model_dump())
        return {"id": task_id, "message": "✅ تسک با موفقیت ایجاد شد"}
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.put("/api/tasks/{task_id}")
async def api_update_task(task_id: int, task: TaskUpdate):
    """ویرایش تسک"""
    try:
        existing = get_task_by_id(task_id)
        if not existing:
            raise HTTPException(status_code=404, detail="تسک یافت نشد")
        
        update_task(task_id, task.model_dump())
        return {"message": "✅ تسک با موفقیت ویرایش شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.patch("/api/tasks/{task_id}/complete")
async def api_complete_task(task_id: int):
    """انجام‌شدن تسک"""
    try:
        existing = get_task_by_id(task_id)
        if not existing:
            raise HTTPException(status_code=404, detail="تسک یافت نشد")
        
        complete_task(task_id)
        return {"message": "✅ تسک با موفقیت انجام شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/api/tasks/{task_id}")
async def api_delete_task(task_id: int):
    """حذف تسک"""
    try:
        existing = get_task_by_id(task_id)
        if not existing:
            raise HTTPException(status_code=404, detail="تسک یافت نشد")
        
        delete_task(task_id)
        return {"message": "✅ تسک با موفقیت حذف شد"}
    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    

# ============================================
# مدل داده تعاملات
# ============================================

class InteractionCreate(BaseModel):
    customer_id: int
    type: str
    result: str
    note: str = ""
    date: str = None

# ============================================
# APIهای تعاملات
# ============================================

@app.post("/api/interactions")
async def create_interaction(interaction: InteractionCreate):
    """ثبت تعامل جدید"""
    conn = get_connection()
    cursor = conn.cursor()
    
    try:
        cursor.execute("SELECT id FROM customers WHERE id = ?", (interaction.customer_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        
        date_value = interaction.date or str(jdatetime.date.today())
        date_value = str(date_value).replace('/', '-')
        
        cursor.execute('''
            INSERT INTO interactions (customer_id, type, date, description, result)
            VALUES (?, ?, ?, ?, ?)
        ''', (
            interaction.customer_id,
            interaction.type,
            date_value,
            interaction.note,
            interaction.result
        ))
        
        interaction_id = cursor.lastrowid
        conn.commit()
        
        return {"id": interaction_id, "message": "تعامل با موفقیت ثبت شد"}
        
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.get("/api/interactions/customer/{customer_id}")
async def get_customer_interactions(customer_id: int):
    """دریافت تعاملات یک مشتری"""
    conn = get_connection()
    cursor = conn.cursor()
    
    cursor.execute('''
        SELECT * FROM interactions 
        WHERE customer_id = ? 
        ORDER BY id DESC
    ''', (customer_id,))
    
    results = cursor.fetchall()
    conn.close()
    
    return [dict(row) for row in results]

@app.delete("/api/interactions/{interaction_id}")
async def delete_interaction(interaction_id: int):
    """حذف یک تعامل"""
    conn = get_connection()
    cursor = conn.cursor()
    
    try:
        cursor.execute("SELECT id FROM interactions WHERE id = ?", (interaction_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="تعامل یافت نشد")
        
        cursor.execute("DELETE FROM interactions WHERE id = ?", (interaction_id,))
        conn.commit()
        
        return {"message": "تعامل با موفقیت حذف شد"}
        
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@app.delete("/api/interactions/customer/{customer_id}/clear")
async def clear_customer_interactions(customer_id: int):
    """حذف تمام تعاملات یک مشتری"""
    conn = get_connection()
    cursor = conn.cursor()
    
    try:
        cursor.execute("SELECT id FROM customers WHERE id = ?", (customer_id,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="مشتری یافت نشد")
        
        cursor.execute("DELETE FROM interactions WHERE customer_id = ?", (customer_id,))
        conn.commit()
        
        return {"message": "تمامی تعاملات با موفقیت حذف شدند"}
        
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        print(f"❌ خطا: {e}")
        raise HTTPException(status_code=500, detail=str(e))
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

@app.get("/api/admin/test")
async def admin_test(current_user: dict = Depends(require_admin)):
    """تست دسترسی مدیر کل"""
    return {"message": f"سلام {current_user['full_name']}، شما مدیر کل هستید!"}

@app.get("/api/manager/test")
async def manager_test(current_user: dict = Depends(require_manager_or_admin)):
    """تست دسترسی مدیر یا مدیر کل"""
    return {"message": f"سلام {current_user['full_name']}، شما مدیر یا مدیر کل هستید!"}