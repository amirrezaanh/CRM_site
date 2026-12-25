import sqlite3
import os
import jdatetime
from datetime import datetime
import hashlib

DB_NAME = "crm.db"

def get_connection():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn



def init_database():
    """ایجاد/بررسی تمام جدول‌های دیتابیس (اجرای ایمن و تکراری)"""
    
    conn = get_connection()
    cursor = conn.cursor()
    
    # ============================================
    # 1. جدول مشتریان
    # ============================================
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            first_name TEXT NOT NULL,
            last_name TEXT NOT NULL,
            phone TEXT NOT NULL,
            national_code TEXT,
            province TEXT,
            city TEXT,
            category TEXT,
            product TEXT,
            business TEXT,
            price INTEGER DEFAULT 0,
            postal_code TEXT,
            birth_date TEXT,
            address TEXT,
            status TEXT DEFAULT 'جدید',
            representative TEXT,
            date TEXT
        )
    ''')
    
    # ============================================
    # 2. جدول تعاملات
    # ============================================
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS interactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER,
            type TEXT,
            date TEXT,
            description TEXT,
            result TEXT,
            FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
        )
    ''')
    
    # ============================================
    # 3. جدول فرصت‌های فروش
    # ============================================
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS opportunities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER,
            title TEXT,
            value INTEGER,
            stage TEXT,
            close_date TEXT,
            FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
        )
    ''')
    
    # ============================================
    # 4. جدول کاربران
    # ============================================
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            full_name TEXT,
            role TEXT DEFAULT 'marketer',
            is_active INTEGER DEFAULT 1,
            last_login TEXT,
            created_at TEXT,
            updated_at TEXT
        )
    ''')
    
    # ============================================
    # 5. جدول فاکتورها
    # ============================================
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS invoices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER NOT NULL,
            invoice_number TEXT UNIQUE NOT NULL,
            date TEXT NOT NULL,
            due_date TEXT,
            visitor TEXT,
            shipping_province TEXT,
            shipping_city TEXT,
            shipping_phone TEXT,
            shipping_address TEXT,
            type TEXT DEFAULT 'فروش',
            payment_type TEXT DEFAULT 'نقد',
            total_items INTEGER DEFAULT 0,
            total_discount INTEGER DEFAULT 0,
            total_price INTEGER DEFAULT 0,
            payment_methods TEXT,
            paid_amount INTEGER DEFAULT 0,
            is_returned INTEGER DEFAULT 0,
            return_reason TEXT,
            return_note TEXT,
            return_date TEXT,
            is_cancelled INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
        )
    ''')
    
    # ============================================
    # 6. جدول آیتم‌های فاکتور
    # ============================================
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS invoice_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            invoice_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            qty INTEGER NOT NULL,
            price INTEGER NOT NULL,
            discount INTEGER DEFAULT 0,
            total INTEGER NOT NULL,
            discount_amount INTEGER DEFAULT 0,
            final_price INTEGER NOT NULL,
            FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
        )
    ''')
    
    # ============================================
    # 7. جدول تسک‌ها
    # ============================================
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            type TEXT NOT NULL,
            priority INTEGER DEFAULT 3,
            due_date TEXT NOT NULL,
            reminder TEXT,
            note TEXT,
            status TEXT DEFAULT 'pending',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            completed_at TEXT,
            FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
        )
    ''')
    
    # ============================================
    # 8. جدول تقویم
    # ============================================
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS calendar_tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            task_title TEXT NOT NULL,
            task_content TEXT,
            task_date TEXT NOT NULL,
            priority INTEGER DEFAULT 3,
            is_done INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    
    # ============================================
    # 9. جدول نشست‌ها
    # ============================================
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            token TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            user_agent TEXT,
            ip_address TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    ''')
    
    # ============================================
    # 10. اضافه کردن ستون‌های جدید به invoices (اگر از قبل وجود دارند، خطا نده)
    # ============================================
    cursor.execute("PRAGMA table_info(invoices)")
    existing_columns = [col[1] for col in cursor.fetchall()]
    
    columns_to_add = {
        'paid_amount': 'INTEGER DEFAULT 0',
        'is_returned': 'INTEGER DEFAULT 0',
        'return_reason': 'TEXT',
        'return_note': 'TEXT',
        'return_date': 'TEXT',
        'is_cancelled': 'INTEGER DEFAULT 0',
        'due_date': 'TEXT',
        'payment_methods': 'TEXT'
    }
    
    for col_name, col_type in columns_to_add.items():
        if col_name not in existing_columns:
            try:
                cursor.execute(f"ALTER TABLE invoices ADD COLUMN {col_name} {col_type}")
                print(f"✅ ستون {col_name} به جدول invoices اضافه شد")
            except Exception as e:
                print(f"ℹ️ خطا در اضافه کردن {col_name}: {e}")
    
    # ============================================
    # 11. اضافه کردن ستون‌های جدید به users
    # ============================================
    cursor.execute("PRAGMA table_info(users)")
    existing_columns = [col[1] for col in cursor.fetchall()]
    
    columns_to_add = {
        'is_active': 'INTEGER DEFAULT 1',
        'last_login': 'TEXT',
        'updated_at': 'TEXT',
        'permissions': "TEXT DEFAULT '[]'"   # ✅ لیست دسترسی‌ها (JSON)
    }
    
    for col_name, col_type in columns_to_add.items():
        if col_name not in existing_columns:
            try:
                cursor.execute(f"ALTER TABLE users ADD COLUMN {col_name} {col_type}")
                print(f"✅ ستون {col_name} به جدول users اضافه شد")
            except Exception as e:
                print(f"ℹ️ خطا در اضافه کردن {col_name}: {e}")
    
    # ============================================
    # 12. اضافه کردن ستون‌های جدید به tasks
    # ============================================
    cursor.execute("PRAGMA table_info(tasks)")
    existing_columns = [col[1] for col in cursor.fetchall()]
    
    columns_to_add = {
        'reminder': 'TEXT',
        'note': 'TEXT',
        'completed_at': 'TEXT'
    }
    
    for col_name, col_type in columns_to_add.items():
        if col_name not in existing_columns:
            try:
                cursor.execute(f"ALTER TABLE tasks ADD COLUMN {col_name} {col_type}")
                print(f"✅ ستون {col_name} به جدول tasks اضافه شد")
            except Exception as e:
                print(f"ℹ️ خطا در اضافه کردن {col_name}: {e}")
    
    # ============================================
    # 13. ایجاد کاربر پیش‌فرض admin اگر وجود ندارد
    # ============================================
    import hashlib
    cursor.execute("SELECT id FROM users WHERE username = 'admin'")
    if not cursor.fetchone():
        hashed_password = hashlib.sha256('1234'.encode()).hexdigest()
        now = str(jdatetime.datetime.now())
        cursor.execute('''
            INSERT INTO users (username, password, full_name, role, is_active, created_at, updated_at)
            VALUES ('admin', ?, 'مدیر سیستم', 'admin', 1, ?, ?)
        ''', (hashed_password, now, now))
        print("✅ کاربر admin با رمز 1234 ایجاد شد")
    
    conn.commit()
    conn.close()
    
    print("✅ دیتابیس با ساختار کامل آماده شد")


def get_all_customers():
    """دریافت لیست همه مشتریان"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM customers ORDER BY id DESC")
    results = cursor.fetchall()
    conn.close()
    return [dict(row) for row in results]


def get_customer_by_id(customer_id):
    """دریافت یک مشتری با آیدی"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM customers WHERE id = ?", (customer_id,))
    result = cursor.fetchone()
    conn.close()
    return dict(result) if result else None


def add_customer(data):
    """افزودن مشتری جدید"""
    conn = get_connection()
    cursor = conn.cursor()
    
    # ✅ یکسان‌سازی فرمت تاریخ (تبدیل / به -)
    date_value = data.get('date', str(jdatetime.date.today()))
    if date_value:
        date_value = str(date_value).replace('/', '-')
    
    cursor.execute('''
        INSERT INTO customers (
            first_name, last_name, phone, national_code, province, city,
            category, product, business, price, postal_code, birth_date,
            address, status, representative, date
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ''', (
        data.get('first_name', ''),
        data.get('last_name', ''),
        data.get('phone', ''),
        data.get('national_code', ''),
        data.get('province', ''),
        data.get('city', ''),
        data.get('category', ''),
        data.get('product', ''),
        data.get('business', ''),
        data.get('price', 0),
        data.get('postal_code', ''),
        data.get('birth_date', ''),
        data.get('address', ''),
        data.get('status', 'جدید'),
        data.get('representative', 'admin'),
        date_value  # ✅ فرمت یکسان با -
    ))
    
    customer_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return customer_id


def update_customer(customer_id, data):
    """ویرایش مشتری"""
    conn = get_connection()
    cursor = conn.cursor()

    if 'date' in data and data['date']:
      data['date'] = str(data['date']).replace('/', '-')
    
    cursor.execute('''
        UPDATE customers SET
            first_name = ?, last_name = ?, phone = ?, national_code = ?,
            province = ?, city = ?, category = ?, product = ?,
            business = ?, price = ?, postal_code = ?, birth_date = ?,
            address = ?, status = ?, representative = ?, date = ?
        WHERE id = ?
    ''', (
        data['first_name'], data['last_name'], data['phone'],
        data.get('national_code'), data.get('province'), data.get('city'),
        data.get('category'), data.get('product'), data.get('business'),
        data.get('price', 0), data.get('postal_code'), data.get('birth_date'),
        data.get('address'), data.get('status', 'جدید'),
        data.get('representative'), data.get('date'),
        customer_id
    ))
    
    conn.commit()
    conn.close()


def delete_customer(customer_id):
    """حذف مشتری"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM customers WHERE id = ?", (customer_id,))
    conn.commit()
    conn.close()


def get_customers_count():
    """تعداد کل مشتریان"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) as count FROM customers")
    result = cursor.fetchone()
    conn.close()
    return result['count'] if result else 0


def search_customers(name=None, phone=None, product=None, date_from=None, date_to=None):
    """جستجوی مشتریان با فیلتر تاریخ"""
    conn = get_connection()
    cursor = conn.cursor()
    
    query = "SELECT * FROM customers WHERE 1=1"
    params = []
    
    if name:
        query += " AND (first_name LIKE ? OR last_name LIKE ?)"
        params.extend([f'%{name}%', f'%{name}%'])
    
    if phone:
        query += " AND phone LIKE ?"
        params.append(f'%{phone}%')
    
    if product:
        query += " AND product LIKE ?"
        params.append(f'%{product}%')
    
    # ✅ فیلتر تاریخ اصلاح شده
    if date_from:
        # تبدیل اعداد فارسی به انگلیسی
        date_from = date_from.replace('۰','0').replace('۱','1').replace('۲','2').replace('۳','3')
        date_from = date_from.replace('۴','4').replace('۵','5').replace('۶','6').replace('۷','7')
        date_from = date_from.replace('۸','8').replace('۹','9')
        date_from = date_from.replace('/', '-')
        # تبدیل به عدد برای مقایسه
        date_from_num = int(date_from.replace('-', ''))
        query += " AND REPLACE(date, '-', '') >= ?"
        params.append(str(date_from_num))
    
    if date_to:
        date_to = date_to.replace('۰','0').replace('۱','1').replace('۲','2').replace('۳','3')
        date_to = date_to.replace('۴','4').replace('۵','5').replace('۶','6').replace('۷','7')
        date_to = date_to.replace('۸','8').replace('۹','9')
        date_to = date_to.replace('/', '-')
        date_to_num = int(date_to.replace('-', ''))
        query += " AND REPLACE(date, '-', '') <= ?"
        params.append(str(date_to_num))
    
    query += " ORDER BY id DESC"
    
    cursor.execute(query, params)
    results = cursor.fetchall()
    conn.close()
    return [dict(row) for row in results]




# ============================================
# جدول تقویم
# ============================================

# database.py - اصلاح get_calendar_tasks
def get_calendar_tasks(user_id, year, month):
    conn = get_connection()
    cursor = conn.cursor()
    try:
        # تاریخ شروع و پایان به صورت میلادی
        start_date = jdatetime.date(year, month, 1).togregorian()
        if month == 12:
            end_date = jdatetime.date(year + 1, 1, 1).togregorian()
        else:
            end_date = jdatetime.date(year, month + 1, 1).togregorian()
        
        cursor.execute('''
            SELECT id, task_title, task_content, task_date, priority, is_done
            FROM calendar_tasks
            WHERE user_id = ? AND task_date >= ? AND task_date < ?
            ORDER BY priority DESC, id DESC
        ''', (user_id, start_date.strftime('%Y-%m-%d'), end_date.strftime('%Y-%m-%d')))
        
        results = cursor.fetchall()
        conn.close()
        
        tasks = []
        for row in results:
            task = dict(row)
            # تبدیل تاریخ میلادی به شمسی برای نمایش
            gd = datetime.strptime(task['task_date'], '%Y-%m-%d')
            jd = jdatetime.date.fromgregorian(date=gd.date())
            task['jalali_date'] = f"{jd.year}/{jd.month:02d}/{jd.day:02d}"
            tasks.append(task)
        return tasks
    except Exception as e:
        print(f"❌ get_calendar_tasks: {e}")
        conn.close()
        return []

def get_calendar_tasks_today(user_id):
    conn = get_connection()
    cursor = conn.cursor()
    today = jdatetime.date.today().togregorian().strftime('%Y-%m-%d')
    cursor.execute('''
        SELECT id, task_title, task_content, task_date, priority, is_done
        FROM calendar_tasks
        WHERE user_id = ? AND task_date = ?
        ORDER BY priority DESC, id DESC
    ''', (user_id, today))
    results = cursor.fetchall()
    conn.close()
    tasks = []
    for row in results:
        task = dict(row)
        parts = task['task_date'].split('-')
        gd = datetime(int(parts[0]), int(parts[1]), int(parts[2]))
        jd = jdatetime.date.fromgregorian(date=gd)
        task['jalali_date'] = f"{jd.year}/{jd.month:02d}/{jd.day:02d}"
        tasks.append(task)
    return tasks

def get_calendar_task(user_id, task_id):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute('''
        SELECT id, task_title, task_content, task_date, priority, is_done
        FROM calendar_tasks
        WHERE id = ? AND user_id = ?
    ''', (task_id, user_id))
    result = cursor.fetchone()
    conn.close()
    if result:
        task = dict(result)
        parts = task['task_date'].split('-')
        gd = datetime(int(parts[0]), int(parts[1]), int(parts[2]))
        jd = jdatetime.date.fromgregorian(date=gd)
        task['jalali_date'] = f"{jd.year}/{jd.month:02d}/{jd.day:02d}"
        return task
    return None

def save_calendar_task(user_id, data):
    conn = get_connection()
    cursor = conn.cursor()
    task_id = data.get('id', 0)
    title = data.get('title', '')
    content = data.get('content', '')
    date_jalali = data.get('date', '')
    priority = data.get('priority', 3)
    try:
        date_jalali = date_jalali.replace('-', '/') # ابتدا یکسان‌سازی
        parts = date_jalali.split('/')
        if len(parts) != 3:
            raise ValueError("فرمت تاریخ نامعتبر است")
        jd = jdatetime.date(int(parts[0]), int(parts[1]), int(parts[2]))
        date_str = jd.togregorian().strftime('%Y-%m-%d')
    except Exception as e:
        print(f"❌ تبدیل تاریخ: {e}")
        conn.close()
        return None
    if task_id > 0:
        cursor.execute('''
            UPDATE calendar_tasks
            SET task_title = ?, task_content = ?, task_date = ?, priority = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ?
        ''', (title, content, date_str, priority, task_id, user_id))
    else:
        cursor.execute('''
            INSERT INTO calendar_tasks (user_id, task_title, task_content, task_date, priority)
            VALUES (?, ?, ?, ?, ?)
        ''', (user_id, title, content, date_str, priority))
        task_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return task_id

def delete_calendar_task(user_id, task_id):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute('DELETE FROM calendar_tasks WHERE id = ? AND user_id = ?', (task_id, user_id))
    conn.commit()
    conn.close()
    return cursor.rowcount > 0

def toggle_calendar_task(user_id, task_id, is_done):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute('''
        UPDATE calendar_tasks
        SET is_done = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND user_id = ?
    ''', (1 if is_done else 0, task_id, user_id))
    conn.commit()
    conn.close()
    return cursor.rowcount > 0


def update_customer_status(customer_id, new_status):
    """به‌روزرسانی وضعیت مشتری"""
    conn = get_connection()
    cursor = conn.cursor()
    
    cursor.execute('''
        UPDATE customers 
        SET status = ?
        WHERE id = ?
    ''', (new_status, customer_id))
    
    conn.commit()
    conn.close()

def get_customers_by_status(status=None):
    """دریافت مشتریان بر اساس وضعیت"""
    conn = get_connection()
    cursor = conn.cursor()
    
    if status:
        cursor.execute("SELECT * FROM customers WHERE status = ? ORDER BY id DESC", (status,))
    else:
        cursor.execute("SELECT * FROM customers ORDER BY id DESC")
    
    results = cursor.fetchall()
    conn.close()
    return [dict(row) for row in results]

def get_funnel_stats():
    """دریافت آمار قیف فروش"""
    conn = get_connection()
    cursor = conn.cursor()
    
    stages = ['جدید', 'تماس اولیه', 'نیازسنجی شده', 'پیگیری', 'پیش فاکتور ارسال شده', 'در انتظار پرداخت', 'فروش موفق', 'باخت']
    stats = {}
    
    for stage in stages:
        cursor.execute("SELECT COUNT(*) as count, COALESCE(SUM(price), 0) as total FROM customers WHERE status = ?", (stage,))
        result = cursor.fetchone()
        stats[stage] = {
            'count': result['count'] if result else 0,
            'total': result['total'] if result else 0
        }
    
    conn.close()
    return stats

# ============================================
# جدول فاکتورها
# ============================================

def get_tasks_by_customer(customer_id):
    """دریافت تسک‌های یک مشتری"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute('''
        SELECT t.*, 
               c.first_name, 
               c.last_name,
               (c.first_name || ' ' || c.last_name) as customer_name
        FROM tasks t
        LEFT JOIN customers c ON t.customer_id = c.id
        WHERE t.customer_id = ?
        ORDER BY t.due_date ASC, t.priority DESC
    ''', (customer_id,))
    results = cursor.fetchall()
    conn.close()
    return [dict(row) for row in results]

def get_all_tasks(status=None, date_from=None, date_to=None):
    """دریافت همه تسک‌ها با فیلتر"""
    conn = get_connection()
    cursor = conn.cursor()
    
    query = '''
        SELECT t.*, 
               c.first_name, 
               c.last_name,
               (c.first_name || ' ' || c.last_name) as customer_name,
               c.phone as customer_phone
        FROM tasks t
        LEFT JOIN customers c ON t.customer_id = c.id
        WHERE 1=1
    '''
    params = []
    
    if status:
        query += " AND t.status = ?"
        params.append(status)
    
    # ✅ فیلتر تاریخ برای due_date
    if date_from:
        date_from = str(date_from).replace('-', '/')
        date_from_num = date_from.replace('/', '')
        query += " AND REPLACE(t.due_date, '/', '') >= ?"
        params.append(date_from_num)
    
    if date_to:
        date_to = str(date_to).replace('-', '/')
        date_to_num = date_to.replace('/', '')
        query += " AND REPLACE(t.due_date, '/', '') <= ?"
        params.append(date_to_num)
    
    query += " ORDER BY t.due_date ASC, t.priority DESC"
    
    cursor.execute(query, params)
    results = cursor.fetchall()
    conn.close()
    return [dict(row) for row in results]

def get_today_tasks():
    """
    دریافت تسک‌های امروز بر اساس یادآور (reminder)
    شامل:
    1. تسک‌هایی که یادآور (reminder) <= امروز دارند (حتی اگر موعد در آینده باشد)
    2. تسک‌هایی که یادآور ندارند اما موعد (due_date) <= امروز دارند
    """
    conn = get_connection()
    cursor = conn.cursor()
    
    today_jalali = str(jdatetime.date.today()).replace('-', '/')
    today_jalali_num = today_jalali.replace('/', '')
    
    # ✅ شرط اصلی: تسک‌های در انتظاری که:
    # - یادآور دارند و یادآور <= امروز باشد
    # - یا یادآور ندارند و موعد <= امروز باشد
    query = '''
        SELECT t.*, 
               c.first_name, 
               c.last_name,
               (c.first_name || ' ' || c.last_name) as customer_name,
               c.phone as customer_phone
        FROM tasks t
        LEFT JOIN customers c ON t.customer_id = c.id
        WHERE t.status = 'pending'
        AND (
            -- شرط 1: یادآور دارد و یادآور <= امروز
            (t.reminder IS NOT NULL AND t.reminder != '' AND REPLACE(t.reminder, '/', '') <= ?)
            OR
            -- شرط 2: یادآور ندارد و موعد <= امروز
            ((t.reminder IS NULL OR t.reminder = '') AND REPLACE(t.due_date, '/', '') <= ?)
        )
        ORDER BY t.due_date ASC, t.priority DESC
    '''
    
    cursor.execute(query, (today_jalali_num, today_jalali_num))
    results = cursor.fetchall()
    conn.close()
    
    return [dict(row) for row in results]


def get_pending_tasks():
    """دریافت تسک‌های در انتظار"""
    return get_all_tasks(status='pending')

def get_task_by_id(task_id):
    """دریافت یک تسک با آیدی"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute('''
        SELECT t.*, 
               c.first_name, 
               c.last_name,
               (c.first_name || ' ' || c.last_name) as customer_name,
               c.phone as customer_phone,
               c.city as customer_city,
               c.status as customer_status
        FROM tasks t
        LEFT JOIN customers c ON t.customer_id = c.id
        WHERE t.id = ?
    ''', (task_id,))
    result = cursor.fetchone()
    conn.close()
    return dict(result) if result else None

def create_task(data):
    """ایجاد تسک جدید"""
    conn = get_connection()
    cursor = conn.cursor()
    
    # ✅ یکسان‌سازی فرمت تاریخ به YYYY/MM/DD
    due_date = data.get('due_date', '')
    if due_date:
        due_date = str(due_date).replace('-', '/')
    
    reminder = data.get('reminder', '')
    if reminder:
        reminder = str(reminder).replace('-', '/')
    
    cursor.execute('''
        INSERT INTO tasks (
            customer_id, title, type, priority, due_date, 
            reminder, note, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ''', (
        data.get('customer_id'),
        data.get('title', ''),
        data.get('type', ''),
        data.get('priority', 3),
        due_date,
        reminder,
        data.get('note', ''),
        'pending',
        str(jdatetime.datetime.now())
    ))
    
    task_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return task_id

def update_task(task_id, data):
    """ویرایش تسک"""
    conn = get_connection()
    cursor = conn.cursor()
    
    # ✅ تبدیل تاریخ به فرمت یکسان (YYYY/MM/DD)
    due_date = data.get('due_date', '')
    if due_date:
        due_date = str(due_date).replace('-', '/')
    
    reminder = data.get('reminder', '')
    if reminder:
        reminder = str(reminder).replace('-', '/')
    
    cursor.execute('''
        UPDATE tasks SET
            title = ?,
            type = ?,
            priority = ?,
            due_date = ?,
            reminder = ?,
            note = ?,
            updated_at = ?
        WHERE id = ?
    ''', (
        data.get('title', ''),
        data.get('type', ''),
        data.get('priority', 3),
        due_date,  # ✅ با فرمت یکسان
        reminder,  # ✅ با فرمت یکسان
        data.get('note', ''),
        str(jdatetime.datetime.now()),
        task_id
    ))
    
    conn.commit()
    conn.close()

def complete_task(task_id):
    """انجام‌شدن تسک"""
    conn = get_connection()
    cursor = conn.cursor()
    
    cursor.execute('''
        UPDATE tasks SET
            status = 'completed',
            completed_at = ?,
            updated_at = ?
        WHERE id = ?
    ''', (str(jdatetime.datetime.now()), str(jdatetime.datetime.now()), task_id))
    
    conn.commit()
    conn.close()

def delete_task(task_id):
    """حذف تسک"""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    conn.commit()
    conn.close()

def get_tasks_stats():
    """دریافت آمار تسک‌ها"""
    conn = get_connection()
    cursor = conn.cursor()
    
    today_jalali = str(jdatetime.date.today()).replace('-', '/')
    today_jalali_num = today_jalali.replace('/', '')
    
    # کل تسک‌های در انتظار
    cursor.execute("SELECT COUNT(*) as count FROM tasks WHERE status = 'pending'")
    pending = cursor.fetchone()['count'] or 0
    
    # تسک‌های امروز (با مقایسه عددی - تاریخ شمسی)
    cursor.execute("SELECT COUNT(*) as count FROM tasks WHERE REPLACE(due_date, '/', '') = ? AND status = 'pending'", (today_jalali_num,))
    today_pending = cursor.fetchone()['count'] or 0
    
    # تسک‌های انجام شده امروز (با مقایسه تاریخ میلادی در completed_at)
    today_miladi = str(jdatetime.date.today())
    cursor.execute("SELECT COUNT(*) as count FROM tasks WHERE completed_at LIKE ?", (today_miladi + '%',))
    today_completed = cursor.fetchone()['count'] or 0
    
    # تسک‌های دیرکرد (تاریخ کمتر از امروز - مقایسه عددی شمسی)
    cursor.execute("SELECT COUNT(*) as count FROM tasks WHERE REPLACE(due_date, '/', '') < ? AND status = 'pending'", (today_jalali_num,))
    overdue = cursor.fetchone()['count'] or 0
    
    conn.close()
    
    return {
        'pending': pending,
        'today_pending': today_pending,
        'today_completed': today_completed,
        'overdue': overdue
    }
