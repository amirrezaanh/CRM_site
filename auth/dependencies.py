# backend/auth/dependencies.py
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from typing import Optional, Dict, Any
from .utils import decode_token
from database import get_connection
import json

security = HTTPBearer(auto_error=False)

async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)
) -> Dict[str, Any]:
    """دریافت کاربر جاری از توکن"""
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="احراز هویت الزامی است",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    token = credentials.credentials
    payload = decode_token(token)
    
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="توکن نامعتبر یا منقضی شده",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    if payload.get('type') != 'access':
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="توکن معتبر نیست",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    username = payload.get('sub')
    if not username:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="توکن نامعتبر",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    # دریافت اطلاعات کاربر از دیتابیس
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, username, full_name, role, parent_id, is_active, permissions, last_login, created_at, updated_at FROM users WHERE username = ?",
        (username,)
    )
    user = cursor.fetchone()
    conn.close()
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="کاربر یافت نشد",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    if not user['is_active']:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="حساب کاربری غیرفعال است"
        )
    
    user_dict = dict(user)
    try:
        perms = json.loads(user_dict.get('permissions') or '[]')
        user_dict['permissions'] = perms if isinstance(perms, list) else []
    except Exception:
        user_dict['permissions'] = []
    return user_dict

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