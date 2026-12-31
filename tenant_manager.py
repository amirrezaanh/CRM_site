# tenant_manager.py
import os
import sqlite3
import secrets
import hashlib
import jdatetime
from typing import Dict, Any, Optional, List

class TenantManager:
    def __init__(self):
        self.master_db_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "master.db")
        self._init_master_db()

    def _init_master_db(self):
        conn = sqlite3.connect(self.master_db_path)
        cursor = conn.cursor()
        
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS tenants (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                slug TEXT UNIQUE NOT NULL,
                db_path TEXT NOT NULL,
                status TEXT DEFAULT 'active',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS super_admins (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                full_name TEXT
            )
        ''')
        
        cursor.execute("SELECT id FROM super_admins WHERE username = 'superadmin'")
        if not cursor.fetchone():
            hashed = hashlib.sha256('super123'.encode()).hexdigest()
            cursor.execute("INSERT INTO super_admins (username, password, full_name) VALUES (?, ?, ?)", 
                           ('superadmin', hashed, 'مدیر کل سیستم'))
        conn.commit()
        conn.close()

    def create_tenant(self, name: str, slug: str, admin_username: str, admin_password: str, admin_full_name: str) -> Dict[str, Any]:
        conn = sqlite3.connect(self.master_db_path)
        cursor = conn.cursor()
        
        cursor.execute("SELECT id FROM tenants WHERE slug = ?", (slug.strip().lower(),))
        if cursor.fetchone():
            conn.close()
            return {"success": False, "message": "این نامک (slug) قبلاً ثبت شده است."}
            
        db_filename = f"tenant_{slug.strip().lower()}_{secrets.token_hex(4)}.db"
        tenants_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tenants_db")
        os.makedirs(tenants_dir, exist_ok=True)
        db_path = os.path.join(tenants_dir, db_filename)
        
        # ساخت دیتابیس اختصاصی و جداول آن
        self._setup_tenant_db(db_path, admin_username, admin_password, admin_full_name)
        
        cursor.execute('INSERT INTO tenants (name, slug, db_path) VALUES (?, ?, ?)', 
                       (name.strip(), slug.strip().lower(), db_path))
        conn.commit()
        conn.close()
        
        return {"success": True, "message": f"مجموعه '{name}' با دیتابیس اختصاصی ایجاد شد."}

    def _setup_tenant_db(self, db_path: str, admin_username: str, admin_password: str, admin_full_name: str):
        from database import init_tenant_schema # این تابع را در مرحله ۲ می‌سازیم
        
        conn = sqlite3.connect(db_path)
        cursor = conn.cursor()
        
        init_tenant_schema(cursor)
        
        hashed_password = hashlib.sha256(admin_password.encode()).hexdigest()
        now = str(jdatetime.datetime.now())
        cursor.execute('''
            INSERT INTO users (username, password, full_name, role, is_active, created_at, updated_at)
            VALUES (?, ?, ?, 'admin', 1, ?, ?)
        ''', (admin_username, hashed_password, admin_full_name, now, now))
        
        conn.commit()
        conn.close()

    def get_tenant_by_slug(self, slug: str) -> Optional[Dict]:
        conn = sqlite3.connect(self.master_db_path)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM tenants WHERE slug = ? AND status = 'active'", (slug.strip().lower(),))
        tenant = cursor.fetchone()
        conn.close()
        return dict(tenant) if tenant else None

    def get_all_tenants(self) -> List[Dict]:
        conn = sqlite3.connect(self.master_db_path)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM tenants ORDER BY id DESC")
        tenants = cursor.fetchall()
        conn.close()
        return [dict(t) for t in tenants]

    def authenticate_superadmin(self, username: str, password: str) -> Optional[Dict]:
        conn = sqlite3.connect(self.master_db_path)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()
        hashed = hashlib.sha256(password.encode()).hexdigest()
        cursor.execute("SELECT id, username, full_name FROM super_admins WHERE username = ? AND password = ?", (username, hashed))
        admin = cursor.fetchone()
        conn.close()
        
        if admin:
            now_str = str(jdatetime.datetime.now())
            # ✅ اضافه کردن تمام فیلدهای اجباری مدل UserResponse برای جلوگیری از خطای Pydantic
            return {
                "id": admin['id'], 
                "username": admin['username'], 
                "full_name": admin['full_name'], 
                "role": "superadmin", 
                "tenant_db_path": "master",
                "is_active": True,          # ✅ فیلد اجباری
                "created_at": now_str,      # ✅ فیلد اجباری
                "updated_at": now_str,      # ✅ فیلد اجباری
                "last_login": None,         # ✅ اختیاری اما بهتر است باشد
                "permissions": [],          # ✅ اختیاری اما بهتر است باشد
                "parent_id": None           # ✅ اختیاری اما بهتر است باشد
            }
        return None

tenant_manager = TenantManager()