# auth/permissions.py
from fastapi import Depends, HTTPException, status
from typing import Dict, List
import json
from .dependencies import get_current_user

# ============================================
# دسترسی‌های پیش‌فرض (برای همه کاربران فعال است)
# ============================================
DEFAULT_PERMISSIONS = [
    'customer.create',      # افزودن مشتری
    'customer.edit',        # ویرایش مشتری
    'customer.status',      # تغییر وضعیت مشتری
    'customer.task',        # ایجاد تسک برای مشتری
    'customer.interaction', # ثبت تعامل برای مشتری
    'funnel.move'           # تغییر مرحله قیف
]

PERMISSION_GROUPS = [
    {'title': 'مشتریان', 'items': [
        {'key': 'customer.create',      'label': 'ایجاد مشتری'},
        {'key': 'customer.edit',        'label': 'ویرایش مشتری'},
        {'key': 'customer.delete',      'label': 'حذف مشتری'},
        {'key': 'customer.status',      'label': 'تغییر وضعیت مشتری'},
        {'key': 'customer.interaction', 'label': 'ثبت تعامل برای مشتری'},
        {'key': 'customer.task',        'label': 'ایجاد تسک برای مشتری'},
    ]},
    {'title': 'قیف فروش', 'items': [
        {'key': 'funnel.move',          'label': 'تغییر مرحله قیف'},
    ]},
    {'title': 'فاکتورها', 'items': [
        {'key': 'invoice.view',         'label': 'مشاهده فاکتورها'},
        {'key': 'invoice.edit',         'label': 'ساخت و ویرایش فاکتورها'},
        {'key': 'invoice.delete',       'label': 'حذف فاکتورها'},
        {'key': 'invoice.return',       'label': 'مرجوع کردن فاکتورها'},
        {'key': 'invoice.payment',      'label': 'تسویه فاکتورها'},
    ]},
    {'title': 'کاربران', 'items': [
        {'key': 'user.manage',          'label': 'ساخت و ویرایش کاربر'},
        {'key': 'user.permissions',     'label': 'تنظیم دسترسی کاربران'},
    ]},
]

ALL_PERMISSIONS = [i['key'] for g in PERMISSION_GROUPS for i in g['items']]
ADMIN_ONLY_GRANTABLE = ['user.manage', 'user.permissions']

def parse_permissions(raw) -> List[str]:
    if not raw:
        return []
    try:
        data = json.loads(raw) if isinstance(raw, str) else raw
        return [p for p in data if p in ALL_PERMISSIONS] if isinstance(data, list) else []
    except Exception:
        return []

def has_permission(user: dict, permission: str) -> bool:
    """بررسی آیا کاربر دسترسی مورد نظر را دارد"""
    if user['role'] == 'admin':
        return True
    # ✅ فقط دسترسی‌های ذخیره‌شده در دیتابیس بررسی می‌شوند
    perms = parse_permissions(user.get('permissions'))
    return permission in perms

def require_permission(permission: str):
    """دکوراتور بررسی دسترسی"""
    async def permission_checker(current_user: Dict = Depends(get_current_user)):
        if current_user['role'] == 'admin':
            return current_user
        # ✅ فقط دسترسی‌های ذخیره‌شده در دیتابیس بررسی می‌شوند
        perms = parse_permissions(current_user.get('permissions'))
        if permission not in perms:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"شما دسترسی '{permission}' را ندارید"
            )
        return current_user
    return permission_checker

def require_any_permission(*keys: str):
    async def checker(current_user: Dict = Depends(get_current_user)):
        if current_user.get('role') == 'admin' or any(has_permission(current_user, k) for k in keys):
            return current_user
        raise HTTPException(status.HTTP_403_FORBIDDEN, "شما دسترسی لازم برای این عملیات را ندارید")
    return checker

require_user_manager        = require_any_permission('user.manage')
require_permissions_manager = require_any_permission('user.permissions')