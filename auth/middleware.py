# auth/middleware.py
import re
import json
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from .utils import decode_token
from .permissions import has_permission
from database import get_connection

# قوانین دسترسی: (متد، الگوی مسیر، دسترسی لازم)
# None یعنی فقط لاگین کافی است | تاپل یعنی هرکدام کافی است | '__admin__' یعنی فقط مدیر کل
RULES = [
    ('GET',    r'^/api/invoices/delete-all$',  '__admin__'),
    ('GET',    r'^/api/invoices/last-number$', ('invoice.view', 'invoice.edit')),
    ('GET',    r'^/api/invoices$',             ('invoice.view', 'invoice.edit', 'invoice.delete', 'invoice.return', 'invoice.payment')),
    ('GET',    r'^/api/invoices/\d+$',         ('invoice.view', 'invoice.edit', 'invoice.delete', 'invoice.return', 'invoice.payment')),
    ('POST',   r'^/api/invoices$',             'invoice.edit'),
    ('PUT',    r'^/api/invoices/\d+$',         'invoice.edit'),
    ('DELETE', r'^/api/invoices/\d+$',         'invoice.delete'),
    ('POST',   r'^/api/invoices/\d+/payment$', 'invoice.payment'),
    ('POST',   r'^/api/invoices/\d+/return$',  'invoice.return'),

    ('POST',   r'^/api/customers$',            'customer.create'),
    ('PUT',    r'^/api/customers/\d+$',        'customer.edit'),
    ('DELETE', r'^/api/customers/\d+$',        'customer.delete'),

    ('PUT',    r'^/api/funnel/customer/\d+/status$', ('funnel.move', 'customer.status')),

    ('POST',   r'^/api/interactions$',                 'customer.interaction'),
    ('DELETE', r'^/api/interactions/\d+$',             'customer.interaction'),
    ('DELETE', r'^/api/interactions/customer/\d+/clear$', 'customer.interaction'),

    ('POST',   r'^/api/tasks$',                'customer.task'),
    ('PUT',    r'^/api/tasks/\d+$',            'customer.task'),
    ('PATCH',  r'^/api/tasks/\d+/complete$',   'customer.task'),
    ('DELETE', r'^/api/tasks/\d+$',            'customer.task'),
]

COMPILED = [(m, re.compile(p), perm) for m, p, perm in RULES]
PUBLIC_API = {'/api/health', '/api/auth/login', '/api/auth/refresh'}


class AuthMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, excluded_paths=None):  # excluded_paths قدیمی نادیده گرفته می‌شود
        super().__init__(app)

    async def dispatch(self, request, call_next):
        path = request.url.path
        method = request.method

        # فایل‌های استاتیک، preflight و مسیرهای عمومی رد می‌شوند
        if method == 'OPTIONS' or not path.startswith('/api/'):
            return await call_next(request)
        if path in PUBLIC_API or path.startswith('/api/auth/'):
            return await call_next(request)  # این‌ها Depends خودشان را دارند

        # ۱) احراز هویت واقعی
        auth_header = request.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return JSONResponse(status_code=401, content={'detail': 'احراز هویت الزامی است'},
                                headers={'WWW-Authenticate': 'Bearer'})

        payload = decode_token(auth_header[7:])
        if not payload or payload.get('type') != 'access':
            return JSONResponse(status_code=401, content={'detail': 'توکن نامعتبر یا منقضی شده'},
                                headers={'WWW-Authenticate': 'Bearer'})

        # ✅ اضافه کردن این بلوک برای عبور سوپر ادمین از بررسی دیتابیس معمولی
        if payload.get('role') == 'superadmin':
            request.state.user = payload
            return await call_next(request)

        # برای کاربران عادی، بررسی sub و دیتابیس
        if not payload.get('sub'):
            return JSONResponse(status_code=401, content={'detail': 'توکن نامعتبر یا منقضی شده'},
                                headers={'WWW-Authenticate': 'Bearer'})

        # ✅ اصلاح: استفاده از tenant_db_path برای اتصال به دیتابیس صحیح
        tenant_db_path = payload.get('tenant_db_path')
        if not tenant_db_path:
            return JSONResponse(status_code=401, content={'detail': 'مسیر دیتابیس tenant در توکن یافت نشد'},
                                headers={'WWW-Authenticate': 'Bearer'})

        conn = get_connection(db_path=tenant_db_path)
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, username, full_name, role, is_active, permissions FROM users WHERE username = ?",
            (payload['sub'],)
        )
        row = cursor.fetchone()
        conn.close()

        if not row:
            return JSONResponse(status_code=401, content={'detail': 'کاربر یافت نشد'})
        user = dict(row)
        if not user['is_active']:
            return JSONResponse(status_code=403, content={'detail': 'حساب کاربری غیرفعال است'})
        try:
            perms = json.loads(user.get('permissions') or '[]')
            user['permissions'] = perms if isinstance(perms, list) else []
        except Exception:
            user['permissions'] = []

        # ۲) بررسی دسترسی طبق قوانین (مسیرهای بدون قانون = فقط لاگین)
        for m, pattern, perm in COMPILED:
            if m == method and pattern.match(path):
                if perm == '__admin__':
                    ok = user['role'] == 'admin'
                elif isinstance(perm, tuple):
                    ok = any(has_permission(user, k) for k in perm)
                else:
                    ok = has_permission(user, perm)
                if not ok:
                    return JSONResponse(status_code=403,
                                        content={'detail': 'شما دسترسی لازم برای این عملیات را ندارید'})
                break

        request.state.user = user
        return await call_next(request)