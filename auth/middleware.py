# backend/auth/middleware.py
from fastapi import Request, HTTPException
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse
from typing import List
import re

class AuthMiddleware(BaseHTTPMiddleware):
    """Middleware برای بررسی احراز هویت در مسیرهای خاص"""
    
    def __init__(self, app, excluded_paths: List[str] = None):
        super().__init__(app)
        self.excluded_paths = excluded_paths or [
            '/',
            '/style.css',
            '/api/auth/login',
            '/api/auth/refresh',
            '/api/health',
            '/js/',
            '/pages/',
            '/api/auth/forgot-password',
            '/api/auth/reset-password'
        ]
    
    async def dispatch(self, request: Request, call_next):
        # بررسی مسیرهای مستثنی
        path = request.url.path
        for excluded in self.excluded_paths:
            if path.startswith(excluded):
                return await call_next(request)
        
        # مسیرهای API نیاز به احراز هویت دارند
        if path.startswith('/api/'):
            auth_header = request.headers.get('Authorization')
            if not auth_header or not auth_header.startswith('Bearer '):
                return JSONResponse(
                    status_code=401,
                    content={"detail": "احراز هویت الزامی است"}
                )
        
        return await call_next(request)