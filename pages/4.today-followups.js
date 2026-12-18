// pages/4.today-followups.js
'use strict';

import { 
    getTodayTasks, 
    getTasksStats, 
    completeTask, 
    deleteTask,
    getTaskById,
    updateTask,
    getTasks
} from '../js/api.js';
import { toast, Modal, initPersianDatepicker } from '../js/components.js';

let allTasks = [];
let filteredTasks = [];
let currentFilters = {
    keyword: '',
    status: 'pending',
    type: 'all',
    priority: 'all',
    dateFrom: '',
    dateTo: ''
};

const priorityMap = {
    4: { label: 'فوری', color: '#F44336', bg: 'rgba(244,67,54,0.15)' },
    3: { label: 'مهم', color: '#FF9800', bg: 'rgba(255,152,0,0.15)' },
    2: { label: 'عادی', color: '#4CAF50', bg: 'rgba(76,175,80,0.15)' },
    1: { label: 'کم', color: '#9E9E9E', bg: 'rgba(158,158,158,0.15)' }
};

const typeIcons = {
    'تماس': 'fa-phone',
    'واتساپ': 'fa-whatsapp',
    'پیامک': 'fa-sms',
    'جلسه': 'fa-handshake',
    'حضوری': 'fa-user-check',
    'پیش فاکتور': 'fa-file-invoice',
    'پرداخت': 'fa-coins',
    'سایر': 'fa-ellipsis-h'
};

// ============================================ */
// توابع تاریخ شمسی
// ============================================ */

function getTodayJalaliNum() {
    const now = new Date();
    const gy = now.getFullYear();
    const gm = now.getMonth() + 1;
    const gd = now.getDate();
    const [jy, jm, jd] = gregorianToJalali(gy, gm, gd);
    return parseInt(`${jy}${String(jm).padStart(2, '0')}${String(jd).padStart(2, '0')}`);
}

function getTodayJalaliStr() {
    const now = new Date();
    const gy = now.getFullYear();
    const gm = now.getMonth() + 1;
    const gd = now.getDate();
    const [jy, jm, jd] = gregorianToJalali(gy, gm, gd);
    return `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
}

function gregorianToJalali(gy, gm, gd) {
    let gy2 = (gm > 2) ? (gy + 1) : gy;
    let days = 355666 + (365 * gy) + (parseInt((gy2 + 3) / 4)) - (parseInt((gy2 + 99) / 100)) + (parseInt((gy2 + 399) / 400)) + gd + [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][gm - 1];
    let jy = -1595 + (33 * parseInt(days / 12053));
    days %= 12053;
    jy += 4 * parseInt(days / 1461);
    days %= 1461;
    if (days > 365) {
        jy += parseInt((days - 1) / 365);
        days = (days - 1) % 365;
    }
    let jm, jd;
    if (days < 186) {
        jm = 1 + parseInt(days / 31);
        jd = 1 + (days % 31);
    } else {
        jm = 7 + parseInt((days - 186) / 30);
        jd = 1 + ((days - 186) % 30);
    }
    return [jy, jm, jd];
}

function jalaliToGregorian(jy, jm, jd) {
    jy = parseInt(jy, 10);
    jm = parseInt(jm, 10);
    jd = parseInt(jd, 10);
    let gy = jy + 1595;
    let days = -355668 + (365 * jy) + (parseInt(jy / 33) * 8) + parseInt(((jy % 33) + 3) / 4) + jd;
    if (jm < 7) {
        days += (jm - 1) * 31;
    } else {
        days += ((jm - 7) * 30) + 186;
    }
    let gy2 = 400 * parseInt(days / 146097);
    days %= 146097;
    if (days > 36524) {
        gy2 += 100 * parseInt(--days / 36524);
        days %= 36524;
        if (days >= 365) days++;
    }
    gy2 += 4 * parseInt(days / 1461);
    days %= 1461;
    if (days > 365) {
        gy2 += parseInt((days - 1) / 365);
        days = (days - 1) % 365;
    }
    let gd = days + 1;
    const sal_a = [0, 31, ((gy2 % 4 === 0 && gy2 % 100 !== 0) || (gy2 % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let gm = 0;
    for (gm = 0; gm < 13 && gd > sal_a[gm]; gm++) {
        gd -= sal_a[gm];
    }
    return [gy2, gm, gd];
}

function convertMiladiToJalali(miladiDate) {
    if (!miladiDate) return '-';
    const parts = miladiDate.split('-');
    if (parts.length !== 3) return miladiDate;
    const [gy, gm, gd] = parts.map(Number);
    const [jy, jm, jd] = gregorianToJalali(gy, gm, gd);
    return `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
}

function dateStrToNum(dateStr) {
    if (!dateStr) return 0;
    const cleaned = dateStr.replace(/[\/\-]/g, '');
    return parseInt(cleaned) || 0;
}

function toPersianDigits(num) {
    if (num === undefined || num === null) return '';
    return num.toString().replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);
}

function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// ============================================ */
// محاسبه دقیق اختلاف روز
// ============================================ */

function getDaysOverdue(dueDateStr) {
    if (!dueDateStr) return 0;
    
    const todayNum = getTodayJalaliNum();
    const dueNum = dateStrToNum(dueDateStr);
    
    if (dueNum >= todayNum) return 0;
    
    const dueParts = dueDateStr.split('/').map(Number);
    const todayParts = getTodayJalaliStr().split('/').map(Number);
    
    if (dueParts.length !== 3 || todayParts.length !== 3) return 0;
    if (dueParts.some(isNaN) || todayParts.some(isNaN)) return 0;
    
    const [gy1, gm1, gd1] = jalaliToGregorian(dueParts[0], dueParts[1], dueParts[2]);
    const [gy2, gm2, gd2] = jalaliToGregorian(todayParts[0], todayParts[1], todayParts[2]);
    
    const d1 = new Date(gy1, gm1 - 1, gd1);
    const d2 = new Date(gy2, gm2 - 1, gd2);
    
    const diffTime = Math.abs(d2 - d1);
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

function isReminderDue(reminderStr) {
    if (!reminderStr) return false;
    const todayNum = getTodayJalaliNum();
    const reminderNum = dateStrToNum(reminderStr);
    return reminderNum <= todayNum;
}

// ============================================ */
// منطق نمایش تسک‌ها
// ============================================ */

function shouldShowTask(task) {
    const todayJalaliStr = getTodayJalaliStr();
    
    if (task.status === 'completed') {
        if (task.completed_at) {
            const completedDate = task.completed_at.split(' ')[0];
            const jalaliCompleted = convertMiladiToJalali(completedDate);
            return jalaliCompleted === todayJalaliStr;
        }
        return false;
    }
    
    if (task.reminder) {
        return isReminderDue(task.reminder);
    }
    
    if (task.due_date) {
        return dateStrToNum(task.due_date) <= getTodayJalaliNum();
    }
    
    return false;
}

// ============================================ */
// توابع اصلی صفحه
// ============================================ */

export async function loadTodayFollowups(container) {
    await loadTasks();
    setupFilters();
    setupEditTaskModal();
    setupTaskDetailModal();
    await updateStats();
}

async function loadTasks() {
    try {
        const data = await getTodayTasks();
        allTasks = data.tasks || [];
        
        filteredTasks = allTasks.filter(task => shouldShowTask(task));
        
        renderTasks();
        await updateStats();
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا در دریافت تسک‌ها');
    }
}

function renderTasks() {
    const container = document.getElementById('tasksListContainer');
    if (!container) return;

    let displayTasks = [...filteredTasks];
    
    // ✅ فیلتر بر اساس کلمه کلیدی (عنوان تسک)
    const keyword = document.getElementById('taskSearchKeyword')?.value?.trim() || '';
    if (keyword) {
        const kw = keyword.toLowerCase();
        displayTasks = displayTasks.filter(t => 
            (t.title || '').toLowerCase().includes(kw)
        );
    }
    
    // ✅ فیلتر وضعیت
    const statusFilter = document.getElementById('taskFilterStatus')?.value || 'all';
    if (statusFilter !== 'all') {
        displayTasks = displayTasks.filter(t => t.status === statusFilter);
    }
    
    // ✅ فیلتر نوع پیگیری
    const typeFilter = document.getElementById('taskFilterType')?.value || 'all';
    if (typeFilter !== 'all') {
        displayTasks = displayTasks.filter(t => t.type === typeFilter);
    }
    
    // ✅ فیلتر اولویت
    const priorityFilter = document.getElementById('taskFilterPriority')?.value || 'all';
    if (priorityFilter !== 'all') {
        displayTasks = displayTasks.filter(t => t.priority === parseInt(priorityFilter));
    }
    
    // ✅ فیلتر تاریخ (از - تا)
    const dateFrom = document.getElementById('taskFilterDateFrom')?.value?.trim() || '';
    const dateTo = document.getElementById('taskFilterDateTo')?.value?.trim() || '';
    
    if (dateFrom) {
        const fromNum = dateStrToNum(dateFrom);
        displayTasks = displayTasks.filter(t => {
            if (!t.due_date) return false;
            return dateStrToNum(t.due_date) >= fromNum;
        });
    }
    
    if (dateTo) {
        const toNum = dateStrToNum(dateTo);
        displayTasks = displayTasks.filter(t => {
            if (!t.due_date) return false;
            return dateStrToNum(t.due_date) <= toNum;
        });
    }

    // مرتب‌سازی
    displayTasks.sort((a, b) => {
        const aOverdue = getDaysOverdue(a.due_date);
        const bOverdue = getDaysOverdue(b.due_date);
        
        if (aOverdue > 0 && bOverdue <= 0) return -1;
        if (aOverdue <= 0 && bOverdue > 0) return 1;
        if (a.priority !== b.priority) return b.priority - a.priority;
        return dateStrToNum(a.due_date) - dateStrToNum(b.due_date);
    });

    const countEl = document.getElementById('tasksCount');
    if (countEl) countEl.textContent = toPersianDigits(displayTasks.length);

    const todayNum = getTodayJalaliNum();

    if (displayTasks.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 50px 20px; color: #6C7293;">
                <i class="fas fa-calendar-check" style="font-size: 48px; display: block; margin-bottom: 15px; color: #4CAF50;"></i>
                <p style="font-size: 16px;">هیچ پیگیری برای امروز وجود ندارد</p>
                <p style="font-size: 13px; color: #4A4D6A; margin-top: 5px;">از صفحه مشتریان تسک جدید ایجاد کنید</p>
            </div>
        `;
        return;
    }

    let html = `<div style="display: flex; flex-direction: column; gap: 12px;">`;
    
    displayTasks.forEach(task => {
        const priority = priorityMap[task.priority] || priorityMap[3];
        const isCompleted = task.status === 'completed';
        const icon = typeIcons[task.type] || 'fa-tasks';
        const customerName = task.customer_name || 'مشتری ناشناس';
        
        const daysOverdue = getDaysOverdue(task.due_date);
        const isOverdue = daysOverdue > 0 && !isCompleted;
        const isDueToday = dateStrToNum(task.due_date) === todayNum && !isCompleted;
        const reminderDue = isReminderDue(task.reminder) && !isCompleted && !isOverdue && !isDueToday;
        
        let statusText = '';
        let statusColor = '';
        let borderColor = 'rgba(30,33,48,0.5)';
        let bgColor = 'rgba(255,255,255,0.04)';
        let borderRight = '';
        let statusIcon = '';
        
        if (isCompleted) {
            statusText = 'انجام شده';
            statusColor = '#4CAF50';
            borderColor = 'rgba(76,175,80,0.2)';
            bgColor = 'rgba(255,255,255,0.02)';
            statusIcon = 'fa-check-circle';
        } else if (isOverdue) {
            statusText = `⚠️ دیرکرد ${toPersianDigits(daysOverdue)} روز`;
            statusColor = '#F44336';
            borderColor = 'rgba(244,67,54,0.4)';
            bgColor = 'rgba(244,67,54,0.08)';
            borderRight = 'border-right: 4px solid #F44336;';
            statusIcon = 'fa-exclamation-circle';
        } else if (isDueToday) {
            statusText = '📅 امروز (موعد)';
            statusColor = '#6366F1';
            borderColor = 'rgba(99,102,241,0.3)';
            bgColor = 'rgba(99,102,241,0.06)';
            borderRight = 'border-right: 4px solid #6366F1;';
            statusIcon = 'fa-calendar-day';
        } else if (reminderDue) {
            statusText = '⏰ یادآور امروز';
            statusColor = '#FF9800';
            borderColor = 'rgba(255,152,0,0.3)';
            bgColor = 'rgba(255,152,0,0.06)';
            borderRight = 'border-right: 4px solid #FF9800;';
            statusIcon = 'fa-bell';
        } else {
            statusText = '📋 در انتظار';
            statusColor = '#6C7293';
            borderColor = 'rgba(139,146,155,0.2)';
            bgColor = 'rgba(255,255,255,0.02)';
            statusIcon = 'fa-clock';
        }
        
        const reminderText = task.reminder ? `یادآور: ${task.reminder}` : 'یادآور: ندارد';
        const dueDateText = `موعد: ${task.due_date || '-'}`;
        const completedJalali = task.completed_at ? convertMiladiToJalali(task.completed_at.split(' ')[0]) : '';
        
        html += `
            <div class="task-item ${isCompleted ? 'task-completed' : ''}" data-task-id="${task.id}" style="
                background: ${bgColor};
                border: 1px solid ${borderColor};
                border-radius: 14px;
                padding: 16px 20px;
                transition: all 0.3s ease;
                opacity: ${isCompleted ? '0.7' : '1'};
                ${!isCompleted ? 'cursor: pointer;' : ''}
                ${borderRight}
            ">
                <div style="display: flex; align-items: flex-start; gap: 14px; flex-wrap: wrap;">
                    <div style="flex-shrink: 0; padding-top: 2px;">
                        <button class="task-complete-btn" data-task-id="${task.id}" 
                                style="
                                    width: 28px; 
                                    height: 28px; 
                                    border-radius: 50%; 
                                    border: 2px solid ${isCompleted ? '#4CAF50' : '#4A4D6A'};
                                    background: ${isCompleted ? '#4CAF50' : 'transparent'};
                                    color: ${isCompleted ? '#FFFFFF' : 'transparent'};
                                    cursor: ${isCompleted ? 'default' : 'pointer'};
                                    transition: all 0.3s ease;
                                    display: flex;
                                    align-items: center;
                                    justify-content: center;
                                    font-size: 14px;
                                "
                                title="${isCompleted ? 'انجام شده' : 'انجام شد'}">
                            ${isCompleted ? '<i class="fas fa-check"></i>' : ''}
                        </button>
                    </div>
                    
                    <div style="flex: 1; min-width: 200px;">
                        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                            <span style="color: #FFFFFF; font-weight: 600; font-size: 15px; ${isCompleted ? 'text-decoration: line-through;' : ''}">
                                ${escapeHtml(task.title)}
                            </span>
                            <span style="
                                background: ${priority.bg};
                                color: ${priority.color};
                                padding: 2px 12px;
                                border-radius: 12px;
                                font-size: 11px;
                                font-weight: 600;
                            ">
                                ${priority.label}
                            </span>
                            <span style="
                                background: rgba(99,102,241,0.1);
                                color: #6366F1;
                                padding: 2px 12px;
                                border-radius: 12px;
                                font-size: 11px;
                                font-weight: 500;
                            ">
                                <i class="fas ${icon}" style="margin-left: 4px;"></i>
                                ${escapeHtml(task.type)}
                            </span>
                            <span style="
                                background: ${isCompleted ? 'rgba(76,175,80,0.15)' : isOverdue ? 'rgba(244,67,54,0.15)' : isDueToday ? 'rgba(99,102,241,0.15)' : reminderDue ? 'rgba(255,152,0,0.15)' : 'rgba(139,146,155,0.1)'};
                                color: ${statusColor};
                                padding: 2px 12px;
                                border-radius: 12px;
                                font-size: 11px;
                                font-weight: 600;
                            ">
                                <i class="fas ${statusIcon}" style="margin-left: 4px;"></i>
                                ${statusText}
                            </span>
                            ${isOverdue ? `
                                <span style="
                                    background: rgba(244,67,54,0.15);
                                    color: #F44336;
                                    padding: 2px 12px;
                                    border-radius: 12px;
                                    font-size: 11px;
                                    font-weight: 600;
                                    animation: pulse-warning 2s ease-in-out infinite;
                                ">
                                    <i class="fas fa-hourglass-end" style="margin-left: 4px;"></i>
                                    ${toPersianDigits(daysOverdue)} روز دیرکرد
                                </span>
                            ` : ''}
                        </div>
                        
                        <div style="display: flex; align-items: center; gap: 16px; margin-top: 8px; flex-wrap: wrap; font-size: 13px; color: #6C7293;">
                            <span>
                                <i class="fas fa-user" style="margin-left: 4px; color: #6366F1;"></i>
                                ${escapeHtml(customerName)}
                            </span>
                            <span>
                                <i class="fas fa-calendar-alt" style="margin-left: 4px; color: ${isOverdue ? '#F44336' : isDueToday ? '#6366F1' : reminderDue ? '#FF9800' : '#6C7293'};"></i>
                                ${dueDateText}
                            </span>
                            <span>
                                <i class="fas fa-bell" style="margin-left: 4px; color: ${reminderDue ? '#FF9800' : '#6C7293'};"></i>
                                ${reminderText}
                            </span>
                            ${task.completed_at ? `
                                <span>
                                    <i class="fas fa-check-circle" style="margin-left: 4px; color: #4CAF50;"></i>
                                    انجام در: ${completedJalali}
                                </span>
                            ` : ''}
                        </div>
                        
                        ${task.note ? `
                            <div style="margin-top: 8px; padding: 8px 12px; background: rgba(255,255,255,0.02); border-radius: 8px; font-size: 12px; color: #A0A5D0; border-right: 3px solid ${isOverdue ? '#F44336' : isDueToday ? '#6366F1' : reminderDue ? '#FF9800' : '#6366F1'};">
                                ${escapeHtml(task.note)}
                            </div>
                        ` : ''}
                    </div>
                    
                    <div style="display: flex; gap: 6px; flex-shrink: 0; align-items: center;">
                        <button class="task-detail-btn" data-task-id="${task.id}" 
                                style="
                                    background: rgba(99,102,241,0.1);
                                    border: 1px solid rgba(99,102,241,0.2);
                                    color: #6366F1;
                                    padding: 6px 14px;
                                    border-radius: 8px;
                                    cursor: pointer;
                                    font-size: 12px;
                                    font-weight: 500;
                                    font-family: 'Vazirmatn', sans-serif;
                                    transition: all 0.3s ease;
                                "
                                title="جزئیات تسک">
                            <i class="fas fa-eye"></i> جزئیات
                        </button>
                        ${!isCompleted ? `
                            <button class="task-edit-btn" data-task-id="${task.id}" 
                                    style="
                                        background: rgba(255,152,0,0.1);
                                        border: 1px solid rgba(255,152,0,0.2);
                                        color: #FF9800;
                                        padding: 6px 14px;
                                        border-radius: 8px;
                                        cursor: pointer;
                                        font-size: 12px;
                                        font-weight: 500;
                                        font-family: 'Vazirmatn', sans-serif;
                                        transition: all 0.3s ease;
                                    "
                                    title="ویرایش تسک">
                                <i class="fas fa-edit"></i> ویرایش
                            </button>
                        ` : ''}
                        <button class="task-delete-btn" data-task-id="${task.id}" 
                                style="
                                    background: rgba(244,67,54,0.1);
                                    border: 1px solid rgba(244,67,54,0.2);
                                    color: #F44336;
                                    padding: 6px 14px;
                                    border-radius: 8px;
                                    cursor: pointer;
                                    font-size: 12px;
                                    font-weight: 500;
                                    font-family: 'Vazirmatn', sans-serif;
                                    transition: all 0.3s ease;
                                "
                                title="حذف تسک">
                            <i class="fas fa-trash"></i> حذف
                        </button>
                    </div>
                </div>
            </div>
        `;
    });
    
    html += `</div>`;
    container.innerHTML = html;
    
    // رویدادها
    container.querySelectorAll('.task-complete-btn').forEach(btn => {
        btn.addEventListener('click', async function(e) {
            e.stopPropagation();
            const taskId = parseInt(this.dataset.taskId);
            if (this.style.cursor === 'default') return;
            await handleCompleteTask(taskId);
        });
    });
    
    container.querySelectorAll('.task-edit-btn').forEach(btn => {
        btn.addEventListener('click', async function(e) {
            e.stopPropagation();
            const taskId = parseInt(this.dataset.taskId);
            await openEditTaskModal(taskId);
        });
    });
    
    container.querySelectorAll('.task-delete-btn').forEach(btn => {
        btn.addEventListener('click', async function(e) {
            e.stopPropagation();
            const taskId = parseInt(this.dataset.taskId);
            await handleDeleteTask(taskId);
        });
    });
    
    container.querySelectorAll('.task-detail-btn').forEach(btn => {
        btn.addEventListener('click', async function(e) {
            e.stopPropagation();
            const taskId = parseInt(this.dataset.taskId);
            await openTaskDetailModal(taskId);
        });
    });
    
    container.querySelectorAll('.task-item:not(.task-completed)').forEach(item => {
        item.addEventListener('click', function() {
            const taskId = parseInt(this.dataset.taskId);
            openTaskDetailModal(taskId);
        });
    });
}

// ============================================ */
// تنظیم فیلترها (اصلاح‌شده)
// ============================================ */

function setupFilters() {
    // ✅ مقداردهی اولیه datepickerها
    setTimeout(() => {
        initPersianDatepicker('#taskFilterDateFrom');
        initPersianDatepicker('#taskFilterDateTo');
    }, 100);

    const searchBtn = document.getElementById('taskSearchBtn');
    const resetBtn = document.getElementById('taskResetBtn');
    
    // ✅ جستجو با Enter در فیلد جستجو
    const searchInput = document.getElementById('taskSearchKeyword');
    if (searchInput) {
        searchInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                renderTasks();
            }
        });
    }
    
    if (searchBtn) {
        searchBtn.addEventListener('click', renderTasks);
    }
    
    if (resetBtn) {
        resetBtn.addEventListener('click', function() {
            document.getElementById('taskSearchKeyword').value = '';
            document.getElementById('taskFilterStatus').value = 'pending';
            document.getElementById('taskFilterType').value = 'all';
            document.getElementById('taskFilterPriority').value = 'all';
            document.getElementById('taskFilterDateFrom').value = '';
            document.getElementById('taskFilterDateTo').value = '';
            renderTasks();
        });
    }
    
    // ✅ فیلترهای dropdown - تغییر خودکار
    ['taskFilterStatus', 'taskFilterType', 'taskFilterPriority'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', renderTasks);
        }
    });
    
    // ✅ فیلترهای تاریخ - تغییر خودکار (با تأخیر)
    ['taskFilterDateFrom', 'taskFilterDateTo'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('change', function() {
                setTimeout(renderTasks, 100);
            });
        }
    });
    
    // خروجی اکسل
    const exportBtn = document.getElementById('btnExportTasksExcel');
    if (exportBtn) {
        exportBtn.addEventListener('click', exportTasksToExcel);
    }
}

// ============================================ */
// آمار
// ============================================ */

async function updateStats() {
    try {
        const stats = await getTasksStats();
        if (!stats) return;
        
        const fmt = (n) => toPersianDigits(n || 0);
        const todayNum = getTodayJalaliNum();
        const todayStr = getTodayJalaliStr();
        
        const displayTasks = allTasks.filter(task => shouldShowTask(task));
        
        const todayTasks = displayTasks.filter(t => {
            if (t.status === 'completed') return false;
            return dateStrToNum(t.due_date) === todayNum || isReminderDue(t.reminder);
        });
        
        const overdueTasks = displayTasks.filter(t => {
            if (t.status === 'completed') return false;
            return dateStrToNum(t.due_date) < todayNum;
        });
        
        const pendingTasks = displayTasks.filter(t => t.status === 'pending');
        
        const todayCompleted = displayTasks.filter(t => {
            if (t.status !== 'completed') return false;
            if (t.completed_at) {
                const completedDate = t.completed_at.split(' ')[0];
                const jalaliCompleted = convertMiladiToJalali(completedDate);
                return jalaliCompleted === todayStr;
            }
            return false;
        });
        
        document.getElementById('todayTasksCount').textContent = fmt(todayTasks.length);
        document.getElementById('todayCompletedCount').textContent = fmt(todayCompleted.length);
        document.getElementById('overdueTasksCount').textContent = fmt(overdueTasks.length);
        document.getElementById('pendingTasksCount').textContent = fmt(pendingTasks.length);
        
    } catch (error) {
        console.error('❌ خطا در آمار:', error);
    }
}

// ============================================ */
// عملیات روی تسک‌ها
// ============================================ */

async function handleCompleteTask(taskId) {
    if (!confirm('آیا از انجام این تسک مطمئن هستید؟')) return;
    
    try {
        await completeTask(taskId);
        toast.success('✅ تسک با موفقیت انجام شد');
        await loadTasks();
    } catch (error) {
        toast.error('خطا در انجام تسک: ' + error.message);
    }
}

async function handleDeleteTask(taskId) {
    if (!confirm('آیا از حذف این تسک مطمئن هستید؟')) return;
    
    try {
        await deleteTask(taskId);
        toast.success('✅ تسک با موفقیت حذف شد');
        await loadTasks();
    } catch (error) {
        toast.error('خطا در حذف تسک: ' + error.message);
    }
}

// ============================================ */
// مودال ویرایش تسک
// ============================================ */

function setupEditTaskModal() {
    const modal = document.getElementById('editTaskModal');
    const form = document.getElementById('editTaskForm');
    if (!modal || !form) return;
    
    if (window.__editTaskModalManager) window.__editTaskModalManager.destroy();
    const modalManager = new Modal('editTaskModal');
    window.__editTaskModalManager = modalManager;
    
    ['closeEditTaskModal', 'cancelEditTaskModal'].forEach(id => {
        const el = modal.querySelector(`#${id}`);
        if (el) {
            const newEl = el.cloneNode(true);
            el.parentNode.replaceChild(newEl, el);
            newEl.addEventListener('click', () => modalManager.close());
        }
    });
    
    setTimeout(() => {
        initPersianDatepicker('#editTaskDueDate');
        initPersianDatepicker('#editTaskReminder');
    }, 100);
    
    form.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const taskId = document.getElementById('editTaskId')?.value;
        if (!taskId) {
            toast.error('شناسه تسک یافت نشد');
            return;
        }
        
        const title = document.getElementById('editTaskTitle')?.value.trim();
        const type = document.getElementById('editTaskType')?.value;
        const priority = document.getElementById('editTaskPriority')?.value;
        const dueDate = document.getElementById('editTaskDueDate')?.value.trim();
        const reminder = document.getElementById('editTaskReminder')?.value.trim();
        const note = document.getElementById('editTaskNote')?.value.trim();
        
        if (!title) { toast.warning('عنوان تسک الزامی است'); return; }
        if (!type) { toast.warning('نوع پیگیری الزامی است'); return; }
        if (!dueDate) { toast.warning('موعد انجام الزامی است'); return; }
        
        try {
            const data = {
                title,
                type,
                priority: parseInt(priority),
                due_date: dueDate,
                reminder: reminder || '',
                note: note || ''
            };
            
            await updateTask(parseInt(taskId), data);
            toast.success('✅ تسک با موفقیت ویرایش شد');
            modalManager.close();
            await loadTasks();
        } catch (error) {
            toast.error('خطا در ویرایش تسک: ' + error.message);
        }
    });
}

async function openEditTaskModal(taskId) {
    try {
        const task = await getTaskById(taskId);
        if (!task) {
            toast.error('تسک یافت نشد');
            return;
        }
        
        document.getElementById('editTaskId').value = task.id;
        document.getElementById('editTaskTitle').value = task.title || '';
        document.getElementById('editTaskType').value = task.type || '';
        document.getElementById('editTaskPriority').value = task.priority || 3;
        document.getElementById('editTaskDueDate').value = task.due_date || '';
        document.getElementById('editTaskReminder').value = task.reminder || '';
        document.getElementById('editTaskNote').value = task.note || '';
        
        document.getElementById('editTaskCustomerName').textContent = 
            task.customer_name || 'مشتری ناشناس';
        document.getElementById('editTaskCustomerPhone').textContent = 
            task.customer_phone || '-';
        
        window.__editTaskModalManager.open();
    } catch (error) {
        toast.error('خطا در دریافت اطلاعات تسک: ' + error.message);
    }
}

// ============================================ */
// مودال جزئیات تسک
// ============================================ */

function setupTaskDetailModal() {
    const modal = document.getElementById('taskDetailModal');
    if (!modal) return;
    
    if (window.__taskDetailModalManager) window.__taskDetailModalManager.destroy();
    const modalManager = new Modal('taskDetailModal');
    window.__taskDetailModalManager = modalManager;
    
    ['closeTaskDetailModal', 'closeTaskDetailBtn'].forEach(id => {
        const el = modal.querySelector(`#${id}`);
        if (el) {
            const newEl = el.cloneNode(true);
            el.parentNode.replaceChild(newEl, el);
            newEl.addEventListener('click', () => modalManager.close());
        }
    });
}

async function openTaskDetailModal(taskId) {
    try {
        const task = await getTaskById(taskId);
        if (!task) {
            toast.error('تسک یافت نشد');
            return;
        }
        
        const priority = priorityMap[task.priority] || priorityMap[3];
        const icon = typeIcons[task.type] || 'fa-tasks';
        const customerName = task.customer_name || 'مشتری ناشناس';
        const daysOverdue = getDaysOverdue(task.due_date);
        const isOverdue = daysOverdue > 0 && task.status !== 'completed';
        const isDueToday = dateStrToNum(task.due_date) === getTodayJalaliNum() && task.status !== 'completed';
        const reminderDue = isReminderDue(task.reminder) && !isOverdue && !isDueToday && task.status !== 'completed';
        
        let statusText = '';
        let statusColor = '';
        if (task.status === 'completed') {
            statusText = '✅ انجام شده';
            statusColor = '#4CAF50';
        } else if (isOverdue) {
            statusText = `⚠️ دیرکرد ${toPersianDigits(daysOverdue)} روز`;
            statusColor = '#F44336';
        } else if (isDueToday) {
            statusText = '📅 امروز (موعد)';
            statusColor = '#6366F1';
        } else if (reminderDue) {
            statusText = '⏰ یادآور امروز';
            statusColor = '#FF9800';
        } else {
            statusText = '📋 در انتظار';
            statusColor = '#6C7293';
        }
        
        const completedJalali = task.completed_at ? convertMiladiToJalali(task.completed_at.split(' ')[0]) : '';
        const createdJalali = task.created_at ? convertMiladiToJalali(task.created_at.split(' ')[0]) : '';
        
        const content = document.getElementById('taskDetailContent');
        content.innerHTML = `
            <div style="margin-bottom: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
                    <h3 style="color: #FFFFFF; font-size: 18px; font-weight: 700;">${escapeHtml(task.title)}</h3>
                    <span style="background: ${priority.bg}; color: ${priority.color}; padding: 4px 16px; border-radius: 20px; font-size: 13px; font-weight: 600;">
                        <i class="fas fa-flag"></i> ${priority.label}
                    </span>
                </div>
            </div>
            
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px;">
                <div class="details-item">
                    <span class="label">نوع پیگیری</span>
                    <span class="value"><i class="fas ${icon}" style="margin-left: 6px; color: #6366F1;"></i> ${escapeHtml(task.type)}</span>
                </div>
                <div class="details-item">
                    <span class="label">وضعیت</span>
                    <span class="value" style="color: ${statusColor};">${statusText}</span>
                </div>
                <div class="details-item">
                    <span class="label">مشتری</span>
                    <span class="value"><i class="fas fa-user" style="margin-left: 6px; color: #6366F1;"></i> ${escapeHtml(customerName)}</span>
                </div>
                <div class="details-item">
                    <span class="label">تلفن مشتری</span>
                    <span class="value">${toPersianDigits(task.customer_phone) || '-'}</span>
                </div>
                <div class="details-item">
                    <span class="label">موعد انجام</span>
                    <span class="value" style="color: ${isOverdue ? '#F44336' : isDueToday ? '#6366F1' : '#FFFFFF'};">${task.due_date || '-'}</span>
                </div>
                <div class="details-item">
                    <span class="label">یادآور</span>
                    <span class="value" style="color: ${reminderDue ? '#FF9800' : '#FFFFFF'};">${task.reminder || 'ندارد'}</span>
                </div>
                ${task.completed_at ? `
                    <div class="details-item">
                        <span class="label">تاریخ انجام</span>
                        <span class="value" style="color: #4CAF50;">${completedJalali}</span>
                    </div>
                ` : ''}
            </div>
            
            ${task.note ? `
                <div class="details-section">
                    <div class="details-section-title"><i class="fas fa-sticky-note"></i> یادداشت</div>
                    <div style="background: rgba(255,255,255,0.04); border-radius: 12px; padding: 16px; border: 1px solid rgba(139,146,155,0.1); color: #A0A5D0; line-height: 1.8;">
                        ${escapeHtml(task.note).replace(/\n/g, '<br>')}
                    </div>
                </div>
            ` : ''}
        `;
        
        window.__taskDetailModalManager.open();
    } catch (error) {
        toast.error('خطا در دریافت اطلاعات تسک: ' + error.message);
    }
}

// ============================================ */
// خروجی اکسل
// ============================================ */

function exportTasksToExcel() {
    const container = document.getElementById('tasksListContainer');
    const taskItems = container.querySelectorAll('.task-item');
    
    if (taskItems.length === 0) {
        toast.warning('هیچ داده‌ای برای خروجی وجود ندارد');
        return;
    }
    
    try {
        let csv = '\uFEFF';
        csv += 'عنوان تسک,نوع پیگیری,اولویت,مشتری,موعد انجام,یادآور,وضعیت,یادداشت\n';
        
        taskItems.forEach(item => {
            const titleEl = item.querySelector('span[style*="font-weight: 600;"]');
            const title = titleEl?.textContent?.trim() || '';
            
            const typeEl = item.querySelector('span[style*="background: rgba(99,102,241,0.1);"]');
            const type = typeEl?.textContent?.trim() || '';
            
            const priorityEl = item.querySelector('span[style*="background: rgba(244,67,54,0.15)"]') || 
                              item.querySelector('span[style*="background: rgba(255,152,0,0.15)"]') ||
                              item.querySelector('span[style*="background: rgba(76,175,80,0.15)"]');
            const priority = priorityEl?.textContent?.trim() || '';
            
            const customerEl = item.querySelector('span i.fa-user')?.parentElement;
            const customer = customerEl?.textContent?.trim() || '';
            
            const dueDateEl = item.querySelector('span i.fa-calendar-alt')?.parentElement;
            const dueDate = dueDateEl?.textContent?.trim().replace('موعد:', '').trim() || '';
            
            const reminderEl = item.querySelector('span i.fa-bell')?.parentElement;
            const reminder = reminderEl?.textContent?.trim().replace('یادآور:', '').trim() || '';
            
            const statusEl = item.querySelector('span[style*="border-radius: 12px; font-size: 11px;"]');
            const status = statusEl?.textContent?.trim() || '';
            
            const noteEl = item.querySelector('div[style*="border-right: 3px solid"]');
            const note = noteEl?.textContent?.trim().replace(/\n/g, ' ').replace(/,/g, '،') || '';
            
            csv += `"${title}","${type}","${priority}","${customer}","${dueDate}","${reminder}","${status}","${note}"\n`;
        });
        
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        const now = new Date();
        const dateStr = now.toLocaleDateString('fa-IR').replace(/\//g, '-');
        link.setAttribute('href', url);
        link.setAttribute('download', `پیگیری‌های_امروز_${dateStr}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        toast.success('فایل با موفقیت دانلود شد');
    } catch (error) {
        console.error('❌ خطا در خروجی اکسل:', error);
        toast.error('خطا در ایجاد فایل');
    }
}