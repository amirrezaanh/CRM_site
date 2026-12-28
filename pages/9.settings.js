// pages/9.settings.js
'use strict';

import { toast, Modal } from '../js/components.js';
import { auth } from '../js/auth.js';
import { setupSettingsTabs, setupUserModal, setupChangePassword, loadUsersTable, setupPermissionsModal } from '../js/components.js';

// ============================================
// ✅ تابع اصلی بارگذاری صفحه تنظیمات
// ============================================
export async function loadSettings(container) {
    const response = await fetch('/pages/9.settings.html');
    if (!response.ok) throw new Error('صفحه تنظیمات پیدا نشد');
    container.innerHTML = await response.text();

    await new Promise(resolve => setTimeout(resolve, 50));

    setupSettingsTabs();
    setupUserModal();
    setupChangePassword();
    setupPermissionsModal();
    setupActivityLogsModal(); // ✅ فراخوانی مودال لاگ
    setupDeleteUserModal();

    const canManageUsers = auth.isAdmin || auth.hasPermission('user.manage');
    const canSetPerms = auth.isAdmin || auth.hasPermission('user.permissions');

    if (canManageUsers || canSetPerms) {
        await loadUsersTable();
        if (!canManageUsers) {
            const addBtn = document.getElementById('openAddUserModal');
            if (addBtn) addBtn.style.display = 'none';
        }
    } else {
        const usersTab = document.querySelector('.settings-tab[data-tab="users"]');
        if (usersTab) usersTab.style.display = 'none';
        const usersPanel = document.querySelector('.settings-panel[data-panel="users"]');
        if (usersPanel) usersPanel.remove();
        const profileTab = document.querySelector('.settings-tab[data-tab="profile"]');
        if (profileTab) profileTab.click();
    }
}

// ============================================
// ✅ مدیریت مودال لاگ فعالیت‌ها با Infinite Scroll
// ============================================
let logsCurrentOffset = 0;
let logsIsLoading = false;
let logsHasMore = true;
let logsObserver = null;

function setupActivityLogsModal() {
    const modal = document.getElementById('activityLogsModal');
    if (!modal) return;

    if (window.__logsModalManager) window.__logsModalManager.destroy();
    const modalManager = new Modal('activityLogsModal');
    window.__logsModalManager = modalManager;

    const openBtn = document.getElementById('openActivityLogsBtn');
    if (openBtn) {
        const newOpenBtn = openBtn.cloneNode(true);
        openBtn.parentNode.replaceChild(newOpenBtn, openBtn);
        
        newOpenBtn.addEventListener('click', () => {
            logsCurrentOffset = 0;
            logsHasMore = true;
            document.getElementById('activityLogsTableBody').innerHTML = `
                <tr><td colspan="5" style="text-align: center; padding: 30px; color: #6C7293;">
                    <i class="fas fa-spinner fa-spin" style="font-size: 24px; color: #6366F1;"></i>
                </td></tr>`;
            document.getElementById('logsEndMessage').style.display = 'none';
            modalManager.open();
            loadMoreLogs();
        });
    }

    const closeBtn = modal.querySelector('#closeActivityLogsModal');
    if (closeBtn) {
        const newCloseBtn = closeBtn.cloneNode(true);
        closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);
        newCloseBtn.addEventListener('click', () => modalManager.close());
    }

    const sentinel = document.getElementById('logsScrollSentinel');
    if (sentinel) {
        logsObserver = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting && logsHasMore && !logsIsLoading) {
                loadMoreLogs();
            }
        }, { root: document.getElementById('activityLogsContainer'), rootMargin: '100px' });
        
        logsObserver.observe(sentinel);
    }
}

async function loadMoreLogs() {
    if (logsIsLoading || !logsHasMore) return;
    logsIsLoading = true;
    
    const sentinel = document.getElementById('logsScrollSentinel');
    if (sentinel) sentinel.style.display = 'block';

    try {
        const response = await fetch(`/api/logs?offset=${logsCurrentOffset}&limit=20`, {
            headers: auth.getHeaders()
        });
        
        if (!response.ok) throw new Error('خطا در دریافت لاگ');
        const result = await response.json();
        
        const tbody = document.getElementById('activityLogsTableBody');
        
        if (logsCurrentOffset === 0) {
            tbody.innerHTML = '';
        }

        if (result.data.length === 0 && logsCurrentOffset === 0) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 30px; color: #6C7293;">هیچ فعالیتی ثبت نشده است</td></tr>`;
            logsHasMore = false;
        } else {
            result.data.forEach(log => {
                const row = document.createElement('tr');
                
                let badgeColor = '#6366F1';
                if (log.action_type.includes('حذف')) badgeColor = '#F44336';
                else if (log.action_type.includes('ورود') || log.action_type.includes('خروج')) badgeColor = '#FF9800';
                else if (log.action_type.includes('تکمیل') || log.action_type.includes('موفق')) badgeColor = '#4CAF50';

                row.innerHTML = `
                    <td>
                        <div style="font-weight: 600; color: #FFFFFF; font-size: 13px;">${log.user_name || 'نامشخص'}</div>
                        <div style="font-size: 11px; color: #6C7293;">${log.user_role || '-'}</div>
                    </td>
                    <td style="font-size: 12px; color: #A0A5D0; direction: ltr; text-align: right;">
                        ${log.created_at_jalali || log.created_at}
                    </td>
                    <td>
                        <span style="background: ${badgeColor}20; color: ${badgeColor}; padding: 3px 10px; border-radius: 12px; font-size: 11px; font-weight: 600;">
                            ${log.action_type}
                        </span>
                    </td>
                    <td style="font-size: 12px; color: #E2E8F0; line-height: 1.6;">
                        ${log.description || '-'}
                    </td>
                    <td style="font-size: 11px; color: #6C7293; direction: ltr; text-align: center;">
                        ${log.ip_address || '-'}
                    </td>
                `;
                tbody.appendChild(row);
            });
        }

        logsCurrentOffset += 20;
        logsHasMore = result.has_more;
        
        if (!logsHasMore) {
            document.getElementById('logsEndMessage').style.display = 'block';
            if (sentinel) sentinel.style.display = 'none';
        }

    } catch (error) {
        console.error('❌ خطا در loadMoreLogs:', error);
        if (logsCurrentOffset === 0) {
            document.getElementById('activityLogsTableBody').innerHTML = `
                <tr><td colspan="5" style="text-align: center; padding: 30px; color: #F44336;">خطا در بارگذاری لاگ‌ها</td></tr>`;
        }
    } finally {
        logsIsLoading = false;
    }
}