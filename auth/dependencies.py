# backend/auth/dependencies.py
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from typing import Optional, Dict, Any
from .utils import decode_token
from database import get_connection
import json

security = HTTPBearer(auto_error=False)

# auth/dependencies.py
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from .utils import decode_token
from database import get_connection

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

def get_current_user(token: str = Depends(oauth2_scheme)):
    """دریافت و اعتبارسنجی کاربر جاری از روی توکن"""
    payload = decode_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="توکن نامعتبر یا منقضی شده است",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    # ✅ اصلاح حیاتی: اگر کاربر سوپر ادمین است، نیازی به جستجو در جدول users نیست
    if payload.get('role') == 'superadmin':
        return payload
    
    # برای کاربران عادی، بررسی فعال بودن در دیتابیس مستاجر (Tenant)
    tenant_db_path = payload.get('tenant_db_path')
    conn = get_connection(db_path=tenant_db_path)
    cursor = conn.cursor()
    
    cursor.execute(
        "SELECT id, username, full_name, role, is_active, permissions, parent_id, last_login, created_at, updated_at FROM users WHERE username = ?",
        (payload['sub'],)
    )
    user = cursor.fetchone()
    conn.close()
    
    if not user or not user['is_active']:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="کاربر یافت نشد یا حساب کاربری غیرفعال است",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    # ادغام اطلاعات توکن با اطلاعات دیتابیس
    return {**payload, **dict(user)}

def require_role(allowed_roles: list):
    """دکوراتور برای بررسی نقش کاربر"""
    async def role_checker(current_user: Dict = Depends(get_current_user)):
        if current_user['role'] not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"دسترسی غیرمجاز. نقش‌های مجاز: {', '.join(allowed_roles)}"
            )
        return current_user
    return role_checker

# نقش‌های از پیش تعریف شده
require_admin = require_role(['admin'])
require_manager_or_admin = require_role(['admin', 'manager'])