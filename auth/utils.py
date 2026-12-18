# backend/auth/utils.py
import hashlib
import jwt
import datetime
import jdatetime
from typing import Dict, Any, Optional

SECRET_KEY = "your-secret-key-here"  # در تولید باید از متغیر محیطی استفاده شود
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 روز
REFRESH_TOKEN_EXPIRE_DAYS = 30

def hash_password(password: str) -> str:
    """هش کردن رمز عبور با SHA256"""
    return hashlib.sha256(password.encode()).hexdigest()

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """بررسی تطابق رمز عبور با هش"""
    return hash_password(plain_password) == hashed_password

def create_access_token(data: Dict[str, Any]) -> str:
    """ایجاد توکن دسترسی"""
    expire = datetime.datetime.utcnow() + datetime.timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode = data.copy()
    to_encode.update({
        "exp": expire,
        "type": "access"
    })
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def create_refresh_token(data: Dict[str, Any]) -> str:
    """ایجاد توکن رفرش"""
    expire = datetime.datetime.utcnow() + datetime.timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    to_encode = data.copy()
    to_encode.update({
        "exp": expire,
        "type": "refresh"
    })
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def decode_token(token: str) -> Optional[Dict[str, Any]]:
    """رمزگشایی توکن"""
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        return None

def get_current_jalali_datetime() -> str:
    """دریافت تاریخ و زمان جاری شمسی"""
    return str(jdatetime.datetime.now())