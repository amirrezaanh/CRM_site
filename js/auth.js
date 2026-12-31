// frontend/js/auth.js
'use strict';

const AUTH_TOKEN_KEY = 'crm_access_token';
const REFRESH_TOKEN_KEY = 'crm_refresh_token';
const USER_KEY = 'crm_user';

export class Auth {
    constructor() {
        this.accessToken = null;
        this.refreshToken = null;
        this.user = null;
        this.isLoading = false;
        this.loadFromStorage();
    }

    loadFromStorage() {
        // بررسی localStorage و sessionStorage
        const accessToken = localStorage.getItem(AUTH_TOKEN_KEY) || sessionStorage.getItem(AUTH_TOKEN_KEY);
        const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY) || sessionStorage.getItem(REFRESH_TOKEN_KEY);
        const user = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
        
        if (accessToken) {
            this.accessToken = accessToken;
        }
        if (refreshToken) {
            this.refreshToken = refreshToken;
        }
        if (user) {
            try {
                this.user = JSON.parse(user);
            } catch (e) {
                this.user = null;
            }
        }
    }

    saveTokens(accessToken, refreshToken, rememberMe = false) {
        this.accessToken = accessToken;
        this.refreshToken = refreshToken;
        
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
        this.refreshToken = null;
        this.user = null;
        
        localStorage.removeItem(AUTH_TOKEN_KEY);
        localStorage.removeItem(REFRESH_TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        sessionStorage.removeItem(AUTH_TOKEN_KEY);
        sessionStorage.removeItem(REFRESH_TOKEN_KEY);
        sessionStorage.removeItem(USER_KEY);
    }

    get isAuthenticated() {
        return !!this.accessToken && !!this.user;
    }

    get isAdmin() {
        return this.user?.role === 'admin';
    }

    get isManager() {
        return this.user?.role === 'admin' || this.user?.role === 'manager';
    }

    get isMarketer() {
        return this.user?.role === 'marketer';
    }

    hasPermission(key) {
        if (this.user?.role === 'admin') return true;
        return (this.user?.permissions || []).includes(key);
    }

    hasAnyPermission(keys) {
        if (this.user?.role === 'admin') return true;
        const perms = this.user?.permissions || [];
        return keys.some(k => perms.includes(k));
    }

    getHeaders() {
        if (this.accessToken) {
            return {
                'Authorization': `Bearer ${this.accessToken}`,
                'Content-Type': 'application/json'
            };
        }
        return { 'Content-Type': 'application/json' };
    }

    getAuthHeader() {
        if (this.accessToken) {
            return { 'Authorization': `Bearer ${this.accessToken}` };
        }
        return {};
    }

    // در کلاس Auth یا تابع login در فایل js/auth.js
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
            
            // ✅ اصلاح حیاتی: استفاده از ثابت‌های تعریف‌شده در بالای فایل
            localStorage.setItem(AUTH_TOKEN_KEY, data.access_token);
            localStorage.setItem(REFRESH_TOKEN_KEY, data.refresh_token);
            localStorage.setItem(USER_KEY, JSON.stringify(data.user));
            
            // ✅ به‌روزرسانی فوری متغیرهای کلاس تا حتی بدون رفرش صفحه هم کار کند
            this.accessToken = data.access_token;
            this.refreshToken = data.refresh_token;
            this.user = data.user;
            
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
            console.warn('خطا در لاگ‌اوت:', error);
        } finally {
            this.clearTokens();
            window.location.href = '/login';
        }
    }

    async refreshToken() {
        if (!this.refreshToken) {
            this.clearTokens();
            return false;
        }

        try {
            const response = await fetch('/api/auth/refresh', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ refresh_token: this.refreshToken })
            });

            if (!response.ok) {
                this.clearTokens();
                return false;
            }

            const data = await response.json();
            // به‌روزرسانی توکن دسترسی در همان storage قبلی
            const storage = localStorage.getItem(AUTH_TOKEN_KEY) ? localStorage : sessionStorage;
            this.accessToken = data.access_token;
            storage.setItem(AUTH_TOKEN_KEY, data.access_token);
            
            return true;
        } catch (error) {
            console.error('خطا در رفرش توکن:', error);
            this.clearTokens();
            return false;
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
                    // تلاش برای رفرش توکن
                    const refreshed = await this.refreshToken();
                    if (refreshed) {
                        // دوباره امتحان کن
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

// ایجاد نمونه سراسری
export const auth = new Auth();
window.auth = auth; // برای دسترسی در کنسول و سایر بخش‌ها

// ============================================
// محافظت از مسیرها
// ============================================

export function requireAuth() {
    if (!auth.isAuthenticated) {
        window.location.href = '/login';
        return false;
    }
    return true;
}

export function requireAdmin() {
    if (!auth.isAuthenticated) {
        window.location.href = '/login';
        return false;
    }
    if (!auth.isAdmin) {
        toast.error('دسترسی غیرمجاز. این بخش فقط برای مدیر کل است.');
        return false;
    }
    return true;
}

export function requireManager() {
    if (!auth.isAuthenticated) {
        window.location.href = '/login';
        return false;
    }
    if (!auth.isManager) {
        toast.error('دسترسی غیرمجاز. این بخش فقط برای مدیران است.');
        return false;
    }
    return true;
}

export function hasAccess(allowedRoles = []) {
    if (!auth.isAuthenticated) return false;
    if (allowedRoles.length === 0) return true;
    return allowedRoles.includes(auth.user?.role);
}

// ============================================
// نمایش اطلاعات کاربر در سایدبار
// ============================================

export function updateUserInfo() {
    if (!auth.user) return;
    
    const userInfo = document.querySelector('.user-info');
    if (!userInfo) return;
    
    const avatar = userInfo.querySelector('.user-avatar');
    const nameEl = userInfo.querySelector('.user-name');
    const roleEl = userInfo.querySelector('.user-role');
    
    if (avatar) {
        avatar.innerHTML = auth.user.full_name.charAt(0) || '👤';
    }
    if (nameEl) {
        nameEl.textContent = auth.user.full_name;
    }
    if (roleEl) {
        const roleMap = {
            'admin': 'مدیر کل',
            'manager': 'مدیر',
            'marketer': 'بازاریاب'
        };
        roleEl.textContent = roleMap[auth.user.role] || auth.user.role;
    }
}

// ============================================
// مدیریت منو بر اساس نقش
// ============================================

export function setupMenuByRole() {
    const menuItems = document.querySelectorAll('.sidebar-nav ul li');
    const invoicePerms = ['invoice.view', 'invoice.edit', 'invoice.delete', 'invoice.return', 'invoice.payment'];

    const pageAccess = {
        'dashboard':       () => true,
        'customers':       () => true,
        'today-followups': () => true,
        'calendar':        () => true,
        'sms':             () => true,
        'sales-funnel':    () => auth.hasAnyPermission(['funnel.move', 'customer.status']),
        'invoice-new':     () => auth.hasPermission('invoice.edit'),
        'invoices':        () => auth.hasAnyPermission(invoicePerms),
        'settings':        () => auth.hasAnyPermission(['user.manage', 'user.permissions']),
    };

    menuItems.forEach(item => {
        const check = pageAccess[item.dataset.page];
        const allowed = check ? check() : true;
        item.style.display = '';                        // رفع باگ عرض منو
        item.classList.toggle('menu-hidden', !allowed);
    });
}