# backend/auth/models.py
from pydantic import BaseModel, Field, validator
from typing import Optional, List
import re

class UserBase(BaseModel):
    username: str
    full_name: str
    role: str = 'marketer'

class UserCreate(UserBase):
    password: str
    parent_id: Optional[int] = None
    sales_target: int = 0
    target_date: Optional[str] = None
    tenant_slug: Optional[str] = None  # ✅ این خط را حتماً اضافه کنید

    @validator('username')
    def validate_username(cls, v):
        if not re.match(r'^[a-zA-Z0-9_]{3,20}$', v):
            raise ValueError('نام کاربری باید بین ۳ تا ۲۰ کاراکتر و شامل حروف، اعداد و زیرخط باشد')
        return v

    @validator('password')
    def validate_password(cls, v):
        if len(v) < 6:
            raise ValueError('رمز عبور باید حداقل ۶ کاراکتر باشد')
        return v

    @validator('role')
    def validate_role(cls, v):
        if v not in ['admin', 'manager', 'marketer']:
            raise ValueError('نقش نامعتبر است')
        return v

class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None
    parent_id: Optional[int] = None
    sales_target: Optional[int] = None
    target_date: Optional[str] = None
    
    @validator('role')
    def validate_role(cls, v):
        if v and v not in ['admin', 'manager', 'marketer']:
            raise ValueError('نقش نامعتبر است')
        return v

class UserChangePassword(BaseModel):
    current_password: str
    new_password: str
    
    @validator('new_password')
    def validate_new_password(cls, v):
        if len(v) < 6:
            raise ValueError('رمز عبور جدید باید حداقل ۶ کاراکتر باشد')
        return v

class UserInDB(BaseModel):
    id: int
    username: str
    full_name: str
    role: str = 'marketer'
    is_active: bool = True
    last_login: Optional[str] = None
    created_at: str
    updated_at: str

# ✅ درست: یک مدل جداگانه برای خروجی بدون رمز
class UserResponse(BaseModel):
    id: int
    username: str
    full_name: str
    role: str
    is_active: bool
    last_login: Optional[str] = None
    created_at: str
    updated_at: str
    permissions: List[str] = []
    parent_id: Optional[int] = None
    sales_target: int = 0
    target_date: Optional[str] = None
    target_start: Optional[str] = None
    parent_name: str | None = None
    profile_image: Optional[str] = None

    class Config:
        from_attributes = True

class LoginRequest(BaseModel):
    username: str
    password: str
    remember_me: bool = False
    tenant_slug: str | None = None

class LoginResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = 'bearer'
    user: UserResponse

class RefreshTokenRequest(BaseModel):
    refresh_token: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = 'bearer'

class PermissionsUpdate(BaseModel):
    permissions: List[str] = []    