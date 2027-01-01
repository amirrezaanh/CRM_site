// frontend/js/api.js
const API_BASE = '/api';
import { auth } from './auth.js';

// js/api.js

// ذخیره تابع fetch اصلی مرورگر
const originalFetch = window.fetch;

window.fetch = async function(url, options = {}) {
    // افزودن توکن به هدر درخواست (اگر وجود داشته باشد)
    if (auth.accessToken) {
        options.headers = {
            ...options.headers,
            'Authorization': `Bearer ${auth.accessToken}`
        };
    }

    try {
        let response = await originalFetch(url, options);

        // ✅ اصلاح حیاتی: اگر خطای 401 بود، اما درخواست خودش رفرش توکن یا لاگین بود، دوباره تلاش نکن!
        if (response.status === 401 && !url.includes('/api/auth/refresh') && !url.includes('/api/auth/login')) {
            
            // تلاش برای دریافت توکن جدید
            const refreshed = await auth.refreshAccessToken();
            
            if (refreshed) {
                // اگر موفق شد، هدر را با توکن جدید به‌روز کن و درخواست را دوباره ارسال کن
                options.headers = {
                    ...options.headers,
                    'Authorization': `Bearer ${auth.accessToken}`
                };
                return originalFetch(url, options);
            } else {
                // اگر رفرش هم ناموفق بود، کاربر را به لاگین بفرست
                auth.clearTokens();
                window.location.href = '/login';
                throw new Error('Session expired');
            }
        }

        return response;
    } catch (error) {
        console.error('❌ خطا در درخواست:', error);
        throw error;
    }
};


export async function getCustomers(page = 1, limit = 50) {
    try {
        const response = await fetch(`${API_BASE}/customers?page=${page}&limit=${limit}`);
        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`خطا در دریافت مشتریان: ${response.status} - ${errorText}`);
        }
        return await response.json(); // برمی‌گرداند: { data: [...], total: ... }
    } catch (error) {
        console.error('❌ خطا در getCustomers:', error);
        return { data: [], total: 0 };
    }
}

export async function searchCustomers(name = '', phone = '', product = '', dateFrom = '', dateTo = '') {
    try {
        let url = `${API_BASE}/customers/search?`;
        if (name) url += `name=${encodeURIComponent(name)}&`;
        if (phone) url += `phone=${encodeURIComponent(phone)}&`;
        if (product) url += `product=${encodeURIComponent(product)}&`;
        if (dateFrom) url += `date_from=${encodeURIComponent(dateFrom)}&`; // ✅ اصلاح نام پارامتر
        if (dateTo) url += `date_to=${encodeURIComponent(dateTo)}&`;       // ✅ اصلاح نام پارامتر
        
        const response = await fetch(url);
        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`خطا در جستجو: ${response.status} - ${errorText}`);
        }
        const data = await response.json();
        return data.results || [];
    } catch (error) {
        console.error('❌ خطا در searchCustomers:', error);
        return [];
    }
}

export async function addCustomer(data) {
    try {
        const response = await fetch(`${API_BASE}/customers`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.detail || 'خطا در ثبت مشتری');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ خطا در ثبت مشتری:', error);
        throw error;
    }
}

export async function updateCustomer(id, data) {
    try {
        const response = await fetch(`${API_BASE}/customers/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.detail || 'خطا در ویرایش مشتری');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ خطا در ویرایش مشتری:', error);
        throw error;
    }
}

export async function deleteCustomer(id) {
    try {
        const response = await fetch(`${API_BASE}/customers/${id}`, { method: 'DELETE' });
        if (!response.ok) throw new Error('خطا در حذف مشتری');
        return await response.json();
    } catch (error) {
        console.error('❌ خطا در حذف مشتری:', error);
        throw error;
    }
}

export async function getCustomerById(id) {
    try {
        const response = await fetch(`${API_BASE}/customers/${id}`);
        if (!response.ok) throw new Error('خطا در دریافت مشتری');
        return await response.json();
    } catch (error) {
        console.error('❌ خطا:', error);
        return null;
    }
}

// ============================================
// APIهای تقویم (بدون تغییر)
// ============================================
export async function getCalendarTasks(year, month) {
    try {
        const response = await fetch(`${API_BASE}/calendar/tasks?year=${year}&month=${month}`);
        if (!response.ok) throw new Error('خطا در دریافت یادداشت‌ها');
        const data = await response.json();
        return data.tasks || [];
    } catch (error) {
        console.error('❌ getCalendarTasks:', error);
        return [];
    }
}

export async function getCalendarToday() {
    try {
        const response = await fetch(`${API_BASE}/calendar/today`);
        if (!response.ok) throw new Error('خطا در دریافت یادداشت‌های امروز');
        const data = await response.json();
        return data.tasks || [];
    } catch (error) {
        console.error('❌ getCalendarToday:', error);
        return [];
    }
}

export async function getCalendarTask(id) {
    try {
        const response = await fetch(`${API_BASE}/calendar/task/${id}`);
        if (!response.ok) throw new Error('خطا در دریافت یادداشت');
        return await response.json();
    } catch (error) {
        console.error('❌ getCalendarTask:', error);
        return null;
    }
}

export async function saveCalendarTask(data) {
    try {
        const response = await fetch(`${API_BASE}/calendar/task`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(errorText || 'خطا در ذخیره یادداشت');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ saveCalendarTask:', error);
        throw error;
    }
}

export async function deleteCalendarTask(id) {
    try {
        const response = await fetch(`${API_BASE}/calendar/task/${id}`, { method: 'DELETE' });
        if (!response.ok) throw new Error('خطا در حذف یادداشت');
        return await response.json();
    } catch (error) {
        console.error('❌ deleteCalendarTask:', error);
        throw error;
    }
}

export async function toggleCalendarTask(id, isDone) {
    try {
        const response = await fetch(`${API_BASE}/calendar/task/${id}/toggle`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_done: isDone })
        });
        if (!response.ok) throw new Error('خطا در تغییر وضعیت');
        return await response.json();
    } catch (error) {
        console.error('❌ toggleCalendarTask:', error);
        throw error;
    }
}

export async function getDashboardStats() {
    try {
        const response = await fetch(`${API_BASE}/dashboard/stats`);
        if (!response.ok) {
            throw new Error(`خطا در دریافت آمار: ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        console.error('❌ خطا در getDashboardStats:', error);
        return null;
    }
}

export async function getTasks(status = null, dateFrom = null, dateTo = null) {
    try {
        let url = `${API_BASE}/tasks?`;
        if (status) url += `status=${encodeURIComponent(status)}&`;
        if (dateFrom) url += `date_from=${encodeURIComponent(dateFrom)}&`;
        if (dateTo) url += `date_to=${encodeURIComponent(dateTo)}&`;
        
        const response = await fetch(url);
        if (!response.ok) throw new Error('خطا در دریافت تسک‌ها');
        return await response.json();
    } catch (error) {
        console.error('❌ getTasks:', error);
        return [];
    }
}

export async function getTodayTasks() {
    try {
        const response = await fetch(`${API_BASE}/tasks/today`);
        if (!response.ok) throw new Error('خطا در دریافت تسک‌های امروز');
        return await response.json();
    } catch (error) {
        console.error('❌ getTodayTasks:', error);
        return { tasks: [] };
    }
}

export async function getPendingTasks() {
    try {
        const response = await fetch(`${API_BASE}/tasks/pending`);
        if (!response.ok) throw new Error('خطا در دریافت تسک‌های در انتظار');
        return await response.json();
    } catch (error) {
        console.error('❌ getPendingTasks:', error);
        return { tasks: [] };
    }
}

export async function getTasksStats() {
    try {
        const response = await fetch(`${API_BASE}/tasks/stats`);
        if (!response.ok) throw new Error('خطا در دریافت آمار تسک‌ها');
        return await response.json();
    } catch (error) {
        console.error('❌ getTasksStats:', error);
        return null;
    }
}

export async function getTasksByCustomer(customerId) {
    try {
        const response = await fetch(`${API_BASE}/tasks/customer/${customerId}`);
        if (!response.ok) throw new Error('خطا در دریافت تسک‌های مشتری');
        const data = await response.json();
        return data.tasks || [];
    } catch (error) {
        console.error('❌ getTasksByCustomer:', error);
        return [];
    }
}

export async function getTaskById(id) {
    try {
        const response = await fetch(`${API_BASE}/tasks/${id}`);
        if (!response.ok) throw new Error('خطا در دریافت تسک');
        return await response.json();
    } catch (error) {
        console.error('❌ getTaskById:', error);
        return null;
    }
}

export async function createTask(data) {
    try {
        const response = await fetch(`${API_BASE}/tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.detail || 'خطا در ایجاد تسک');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ createTask:', error);
        throw error;
    }
}

export async function updateTask(id, data) {
    try {
        const response = await fetch(`${API_BASE}/tasks/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.detail || 'خطا در ویرایش تسک');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ updateTask:', error);
        throw error;
    }
}

export async function completeTask(id) {
    try {
        const response = await fetch(`${API_BASE}/tasks/${id}/complete`, {
            method: 'PATCH'
        });
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.detail || 'خطا در انجام تسک');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ completeTask:', error);
        throw error;
    }
}

export async function deleteTask(id) {
    try {
        const response = await fetch(`${API_BASE}/tasks/${id}`, {
            method: 'DELETE'
        });
        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.detail || 'خطا در حذف تسک');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ deleteTask:', error);
        throw error;
    }
}

export async function getUsers() {
    try {
        const response = await fetch('/api/auth/users', {
            headers: auth.getHeaders()
        });
        if (!response.ok) throw new Error('خطا در دریافت کاربران');
        return await response.json();
    } catch (error) {
        console.error('❌ getUsers:', error);
        throw error;
    }
}

export async function createUser(data) {
    try {
        const response = await fetch('/api/auth/users', {
            method: 'POST',
            headers: auth.getHeaders(),
            body: JSON.stringify(data)
        });
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در ایجاد کاربر');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ createUser:', error);
        throw error;
    }
}

export async function updateUser(id, data) {
    try {
        const response = await fetch(`/api/auth/users/${id}`, {
            method: 'PUT',
            headers: auth.getHeaders(),
            body: JSON.stringify(data)
        });
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در ویرایش کاربر');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ updateUser:', error);
        throw error;
    }
}

export async function deleteUser(id) {
    try {
        const response = await fetch(`/api/auth/users/${id}`, {
            method: 'DELETE',
            headers: auth.getHeaders()
        });
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در حذف کاربر');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ deleteUser:', error);
        throw error;
    }
}

export async function toggleUserActive(id) {
    try {
        const response = await fetch(`/api/auth/users/${id}/toggle-active`, {
            method: 'PATCH',
            headers: auth.getHeaders()
        });
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در تغییر وضعیت کاربر');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ toggleUserActive:', error);
        throw error;
    }
}

export async function changePassword(data) {
    try {
        const response = await fetch('/api/auth/change-password', {
            method: 'POST',
            headers: auth.getHeaders(),
            body: JSON.stringify(data)
        });
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در تغییر رمز عبور');
        }
        return await response.json();
    } catch (error) {
        console.error('❌ changePassword:', error);
        throw error;
    }
}

export async function getActivityLogs(offset = 0, limit = 20) {
    const response = await fetch(`/api/logs?offset=${offset}&limit=${limit}`, {
        headers: auth.getHeaders()
    });
    if (!response.ok) throw new Error('خطا در دریافت لاگ فعالیت‌ها');
    return await response.json();
}