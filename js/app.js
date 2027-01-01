// ============================================
// فایل اصلی - مدیریت کل برنامه
// ============================================

import { auth } from './auth.js';
import { 
    renderSidebar, 
    renderHeader, 
    updateHeaderTitle, 
    setupReminderTabs,
    updateUserInfo,          // ✅ حالا این تابع وجود دارد
    setupMenuByRole,         // ✅ این هم اضافه شد
    setupSettingsTabs,
    setupUserModal,
    setupChangePassword,
    loadUsersTable
} from './components.js';
import { loadPage } from './pages-loader.js';


// ============================================
// وقتی صفحه بارگذاری شد
// ============================================

(async function initApp() {
    // ۱. بررسی احراز هویت
    const isAuthenticated = await auth.checkAuth();

    if (!isAuthenticated) {
        // اگر در صفحه لاگین نیستیم، به لاگین هدایت کن
        if (!window.location.pathname.includes('/login')) {
            window.location.href = '/login';
        }
        return;
    }

    // اگر در صفحه لاگین هستیم و احراز شده‌ایم، به صفحه اصلی هدایت شو
    if (window.location.pathname.includes('/login')) {
        window.location.href = '/';
        return;
    }

    // ۲. بارگذاری برنامه
    loadApp();

})();

function loadApp() {
    // رندر سایدبار
    const sidebarContainer = document.getElementById('sidebarContainer');
    renderSidebar(sidebarContainer);

    // به‌روزرسانی اطلاعات کاربر در سایدبار
    updateUserInfo();
    setupMenuByRole();

    // رندر هدر
    const headerContainer = document.getElementById('headerContainer');
    
    // ✅ تعیین صفحه پیش‌فرض بر اساس نقش کاربر
    const defaultPage = auth.user?.role === 'superadmin' ? 'tenants' : 'dashboard';
    
    // فعال کردن آیتم منوی مربوطه قبل از لود صفحه
    const menuItems = document.querySelectorAll('.sidebar-nav ul li');
    menuItems.forEach(i => i.classList.remove('active'));
    const activeMenuItem = document.querySelector(`.sidebar-nav ul li[data-page="${defaultPage}"]`);
    if (activeMenuItem) {
        activeMenuItem.classList.add('active');
        const title = activeMenuItem.querySelector('a span')?.textContent || 'صفحه';
        renderHeader(headerContainer, title);
    }

    // بارگذاری صفحه پیش‌فرض
    loadPage(defaultPage);
    
    menuItems.forEach(item => {
        item.addEventListener('click', function(e) {
            e.preventDefault();

            // حذف کلاس active از همه آیتم‌ها
            menuItems.forEach(i => i.classList.remove('active'));

            // اضافه کردن کلاس active به آیتم کلیک شده
            this.classList.add('active');

            // دریافت نام صفحه و عنوان
            const page = this.dataset.page;
            const title = this.querySelector('a span')?.textContent || 'صفحه';

            // به‌روزرسانی عنوان هدر
            updateHeaderTitle(title);

            // بارگذاری صفحه مربوطه
            loadPage(page);
        });
    });

    // ============================================
    // دکمه خروج
    // ============================================

    const logoutBtn = document.querySelector('.logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async function(e) {
            e.preventDefault();
            if (confirm('آیا از خروج از سیستم مطمئن هستید؟')) {
                await auth.logout();
            }
        });
    }

    // ============================================
    // تنظیمات صفحه (اگر بارگذاری شد)
    // ============================================

    // این قسمت توسط pages-loader اجرا می‌شود

    console.log('✅ CRM - بارگذاری شد!');
    console.log(`👤 کاربر: ${auth.user?.full_name} (${auth.user?.role})`);
}