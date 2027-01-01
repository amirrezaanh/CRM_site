// js/auth.js
const AUTH_TOKEN_KEY = 'crm_access_token';
const REFRESH_TOKEN_KEY = 'crm_refresh_token';
const USER_KEY = 'crm_user';

class Auth {
    constructor() {
        this.accessToken = null;
        this._refreshToken = null; // ✅ تغییر نام برای جلوگیری از تداخل با نام متد
        this.user = null;
        this.loadFromStorage();
    }

    loadFromStorage() {
        const accessToken = localStorage.getItem(AUTH_TOKEN_KEY) || sessionStorage.getItem(AUTH_TOKEN_KEY);
        const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY) || sessionStorage.getItem(REFRESH_TOKEN_KEY);
        const user = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
        
        if (accessToken) this.accessToken = accessToken;
        if (refreshToken) this._refreshToken = refreshToken;
        if (user) {
            try {
                this.user = JSON.parse(user);
            } catch (e) {
                this.user = null;
            }
        }
    }

    get isAuthenticated() {
        return !!this.accessToken;
    }

    // بررسی مدیر بودن کاربر
    get isAdmin() {
        return this.user?.role === 'admin';
    }

    // بررسی دسترسی کاربر
    hasPermission(permission) {
        if (this.isAdmin) return true;

        const permissions = Array.isArray(this.user?.permissions)
            ? this.user.permissions
            : [];

        return permissions.includes(permission);
    }

    getHeaders() {
        return {
            'Authorization': `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json'
        };
    }

    saveTokens(accessToken, refreshToken, rememberMe = false) {
        this.accessToken = accessToken;
        this._refreshToken = refreshToken; // ✅ استفاده از نام جدید
        
        const storage = rememberMe ? localStorage : sessionStorage;
        storage.setItem(AUTH_TOKEN_KEY, accessToken);
        storage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    }

    saveUser(user, rememberMe = false) {
        this.user = user;
        const storage = rememberMe ? localStorage : sessionStorage;
        storage.setItem(USER_KEY, JSON.stringify(user));
    }

    clearTokens() {
        this.accessToken = null;
        this._refreshToken = null;
        this.user = null;
        localStorage.removeItem(AUTH_TOKEN_KEY);
        localStorage.removeItem(REFRESH_TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        sessionStorage.removeItem(AUTH_TOKEN_KEY);
        sessionStorage.removeItem(REFRESH_TOKEN_KEY);
        sessionStorage.removeItem(USER_KEY);
    }

    // ✅ تغییر نام متد برای جلوگیری از تداخل با متغیر this._refreshToken
    async refreshAccessToken() {
        if (!this._refreshToken) {
            this.clearTokens();
            return false;
        }

        try {
            // استفاده از originalFetch یا fetch معمولی (چون در api.js استثنا قائل شدیم، ایمن است)
            const response = await fetch('/api/auth/refresh', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ refresh_token: this._refreshToken })
            });

            if (!response.ok) {
                this.clearTokens();
                return false; // ✅ این خط باعث می‌شود حلقه متوقف شود
            }

            const data = await response.json();
            const storage = localStorage.getItem('crm_access_token') ? localStorage : sessionStorage;
            this.accessToken = data.access_token;
            storage.setItem('crm_access_token', data.access_token);
            
            return true;
        } catch (error) {
            console.error('خطا در رفرش توکن:', error);
            this.clearTokens();
            return false;
        }
    }

    async login(username, password, tenantSlug = null) {
        try {
            const payload = {
                username: username,
                password: password,
                tenant_slug: tenantSlug
            };

            const response = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || 'خطا در ورود به سیستم');
            }

            const data = await response.json();
            
            // ✅ استفاده از متدهای استاندارد ذخیره‌سازی که this.accessToken را هم به‌روز می‌کنند
            this.saveTokens(data.access_token, data.refresh_token, true);
            this.saveUser(data.user, true);
            
            return data;
        } catch (error) {
            console.error('❌ خطا در لاگین:', error);
            throw error;
        }
    }

    async logout() {
        try {
            if (this.accessToken) {
                await fetch('/api/auth/logout', {
                    method: 'POST',
                    headers: this.getHeaders()
                });
            }
        } catch (error) {
            console.error('خطا در خروج:', error);
        } finally {
            this.clearTokens();
            window.location.href = '/login';
        }
    }

    async checkAuth() {
        if (!this.isAuthenticated) {
            return false;
        }

        try {
            const response = await fetch('/api/auth/me', {
                headers: this.getHeaders()
            });

            if (!response.ok) {
                if (response.status === 401) {
                    const refreshed = await this.refreshAccessToken(); // ✅ فراخوانی متد با نام جدید
                    if (refreshed) {
                        return this.checkAuth();
                    }
                }
                this.clearTokens();
                return false;
            }

            const user = await response.json();
            this.user = user;
            const storage = localStorage.getItem(USER_KEY) ? localStorage : sessionStorage;
            storage.setItem(USER_KEY, JSON.stringify(user));
            return true;
        } catch (error) {
            console.error('خطا در بررسی احراز هویت:', error);
            return false;
        }
    }
}

export const auth = new Auth();