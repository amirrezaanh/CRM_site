// js/pages-loader.js
'use strict';

import { setupAllDatepickers } from './components.js';
import { loadDashboard } from '../pages/1.dashboard.js';
import { loadCustomers } from '../pages/2.customers.js';
import { loadCalendar } from '../pages/5.calendar.js';
import { loadFunnelPage } from '../pages/3.sales-funnel.js';
import { loadInvoiceNew } from '../pages/6.invoice-new.js';
import { loadInvoices } from '../pages/7.invoices.js';
import { loadTodayFollowups } from '../pages/4.today-followups.js';

import { auth } from './auth.js';
import { setupSettingsTabs, setupUserModal, setupChangePassword, loadUsersTable, setupPermissionsModal } from './components.js';

// ============================================
// توابع کمکی برای صفحات در حال توسعه
// ============================================

function renderUnderConstruction(container, title, icon) {
    if (icon === undefined) icon = 'fa-code';
    container.innerHTML = `
        <div style="background: #131626; border-radius: 16px; padding: 60px 40px; border: 1px solid #1E2130; text-align: center; margin-top: 20px;">
            <div style="font-size: 64px; color: #6366F1; margin-bottom: 20px;">
                <i class="fas ${icon}"></i>
            </div>
            <h2 style="color: #FFFFFF; font-size: 24px; font-weight: 700; margin-bottom: 12px;">
                صفحه ${title}
            </h2>
            <p style="color: #6C7293; font-size: 16px; margin-bottom: 8px;">
                در حال توسعه و آماده‌سازی...
            </p>
            <p style="color: #4A4D6A; font-size: 13px;">
                به زودی اضافه می‌شود
            </p>
            <div style="margin-top: 20px; display: flex; justify-content: center; gap: 8px;">
                <span style="display: inline-block; width: 8px; height: 8px; background: #6366F1; border-radius: 50%; animation: pulse 1.5s ease-in-out infinite;"></span>
                <span style="display: inline-block; width: 8px; height: 8px; background: #6366F1; border-radius: 50%; animation: pulse 1.5s ease-in-out infinite 0.3s;"></span>
                <span style="display: inline-block; width: 8px; height: 8px; background: #6366F1; border-radius: 50%; animation: pulse 1.5s ease-in-out infinite 0.6s;"></span>
            </div>
        </div>
        <style>
            @keyframes pulse {
                0%, 100% { opacity: 0.3; transform: scale(0.8); }
                50% { opacity: 1; transform: scale(1.2); }
            }
        </style>
    `;
}

async function loadFunnel(container) {
    var response = await fetch('/pages/3.sales-funnel.html');
    if (!response.ok) throw new Error('صفحه قیف فروش پیدا نشد');
    container.innerHTML = await response.text();
    
    await new Promise(function(resolve) { setTimeout(resolve, 50); });
    setupAllDatepickers(container);
    
    var module = await import('../pages/3.sales-funnel.js');
    await module.loadFunnelPage(container);
}

async function loadSms(container) {
    renderUnderConstruction(container, 'پیامک‌ها', 'fa-sms');
}

async function loadSettings(container) {
    var response = await fetch('/pages/9.settings.html');
    if (!response.ok) throw new Error('صفحه تنظیمات پیدا نشد');
    container.innerHTML = await response.text();

    await new Promise(function(resolve) { setTimeout(resolve, 50); });

    setupSettingsTabs();
    setupUserModal();
    setupChangePassword();
    setupPermissionsModal();   // ✅ جدید

    const canManageUsers = auth.isAdmin || auth.hasPermission('user.manage');
    const canSetPerms = auth.isAdmin || auth.hasPermission('user.permissions');

    if (canManageUsers || canSetPerms) {
        await loadUsersTable();
        if (!canManageUsers) {
            var addBtn = document.getElementById('openAddUserModal');
            if (addBtn) addBtn.style.display = 'none';
        }
    } else {
        var usersTab = document.querySelector('.settings-tab[data-tab="users"]');
        if (usersTab) usersTab.style.display = 'none';
        var usersPanel = document.querySelector('.settings-panel[data-panel="users"]');
        if (usersPanel) usersPanel.remove();
        var profileTab = document.querySelector('.settings-tab[data-tab="profile"]');
        if (profileTab) profileTab.click();
    }
}

// ============================================
// نگاشت صفحات به توابع
// ============================================

var pageHandlers = {
    'dashboard': loadDashboard,
    'customers': loadCustomers,
    'calendar': loadCalendar,
    'sales-funnel': loadFunnel,
    'today-followups': loadTodayFollowups,
    'invoice-new': loadInvoiceNew,
    'invoices': loadInvoices,
    'sms': loadSms,
    'settings': loadSettings
};

var pageFileNames = {
    'dashboard': '1.dashboard',
    'customers': '2.customers',
    'sales-funnel': '3.sales-funnel',
    'today-followups': '4.today-followups',
    'calendar': '5.calendar',
    'invoice-new': '6.invoice-new',
    'invoices': '7.invoices',
    'sms': '8.sms',
    'settings': '9.settings'
};

var protectedModals = ['calNoteModal', 'calDetailModal', 'reminderModal'];

// ============================================
// تابع اصلی لود صفحه
// ============================================

export async function loadPage(pageName) {
    // حذف مودال‌های غیرمحافظت شده
    try {
        var modals = document.querySelectorAll('.modal-overlay');
        for (var i = 0; i < modals.length; i++) {
            var el = modals[i];
            if (protectedModals.indexOf(el.id) === -1) {
                if (el && el.parentNode) {
                    el.parentNode.removeChild(el);
                }
            }
        }
    } catch(e) {
        console.warn('خطا در حذف مودال:', e);
    }
    
    document.body.style.overflow = '';
    
    // پاک کردن datepickerها
    try {
        var dateInputs = document.querySelectorAll('.persian-date-input');
        for (var j = 0; j < dateInputs.length; j++) {
            var input = dateInputs[j];
            if (input && input.__datepickerInstance) {
                input.__datepickerInstance.destroy();
                delete input.__datepickerInstance;
            }
            if (input) {
                delete input.dataset.datepickerInitialized;
            }
        }
    } catch(e) {
        console.warn('خطا در پاک کردن datepicker:', e);
    }
    
    var container = document.getElementById('pageContent');
    if (!container) {
        console.error('❌ container pageContent یافت نشد');
        return;
    }
    
    // نمایش لودینگ
    container.innerHTML = `
        <div style="text-align: center; padding: 50px; color: #6C7293;">
            <i class="fas fa-spinner fa-spin" style="font-size: 32px; color: #6366F1;"></i>
            <p style="margin-top: 15px;">در حال بارگذاری...</p>
        </div>
    `;
    
    try {
        var fileName = pageFileNames[pageName] || pageName;
        var response = await fetch('/pages/' + fileName + '.html');
        
        if (response.ok) {
            container.innerHTML = await response.text();
            await new Promise(function(resolve) { setTimeout(resolve, 50); });
            setupAllDatepickers(container);
            
            var handler = pageHandlers[pageName];
            if (handler) {
                await handler(container);
            }
        } else {
            throw new Error('صفحه ' + pageName + ' پیدا نشد');
        }
        
        console.log('✅ صفحه ' + pageName + ' بارگذاری شد');
    } catch (error) {
        console.error('❌ خطا:', error);
        container.innerHTML = 
            '<div style="background: #131626; border-radius: 16px; padding: 40px; border: 1px solid #1E2130; text-align: center; margin-top: 20px;">' +
                '<i class="fas fa-exclamation-triangle" style="font-size: 48px; color: #FF9800; display: block; margin-bottom: 15px;"></i>' +
                '<p style="color: #6C7293; font-size: 16px;">خطا در بارگذاری صفحه</p>' +
                '<p style="color: #4A4D6A; font-size: 13px; margin-top: 8px;">' + error.message + '</p>' +
                '<button onclick="location.reload()" style="margin-top: 16px; background: #6366F1; color: white; border: none; padding: 10px 30px; border-radius: 10px; cursor: pointer; font-family: Vazirmatn, sans-serif; font-weight: 600;">' +
                    '<i class="fas fa-sync"></i> تلاش مجدد' +
                '</button>' +
            '</div>';
    }
}