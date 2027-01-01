// js/pages/Dashboard.js
'use strict';

import { 
    getDashboardStats, 
    getCalendarToday, 
    toggleCalendarTask, 
    deleteCalendarTask,
    getTodayTasks,
    getTasksStats
} from '../js/api.js';
import { toast, Modal } from '../js/components.js';
import { auth } from '../js/auth.js';

let calPriorities = {
    5: { name: 'بحرانی', color: '#8B0000' },
    4: { name: 'خیلی مهم', color: '#D32F2F' },
    3: { name: 'مهم', color: '#FF9800' },
    2: { name: 'معمولی', color: '#4CAF50' },
    1: { name: 'کم اهمیت', color: '#9E9E9E' }
};

const taskPriorityMap = {
    4: { label: 'فوری', color: '#F44336', bg: 'rgba(244,67,54,0.15)' },
    3: { label: 'مهم', color: '#FF9800', bg: 'rgba(255,152,0,0.15)' },
    2: { label: 'عادی', color: '#4CAF50', bg: 'rgba(76,175,80,0.15)' },
    1: { label: 'کم', color: '#9E9E9E', bg: 'rgba(158,158,158,0.15)' }
};

const taskTypeIcons = {
    'تماس': 'fa-phone',
    'واتساپ': 'fa-whatsapp',
    'پیامک': 'fa-sms',
    'جلسه': 'fa-handshake',
    'حضوری': 'fa-user-check',
    'پیش فاکتور': 'fa-file-invoice',
    'پرداخت': 'fa-coins',
    'سایر': 'fa-ellipsis-h'
};

// ============================================
// ✅ تابع اصلی لود داشبورد
// ============================================
export async function loadDashboard(container) {
    await Promise.all([
        updateDashboardStats(),
        loadDailyNotes(),
        loadOverdueTasksWidget(),
        loadTodayFollowupsWidget(),
        loadFunnelWidget(),
        loadSalesTargetWidget(),
    ]);
    setupAddNoteButton();
}

// ============================================
// آمار بالای صفحه
// ============================================

async function updateDashboardStats() {
    try {
        const stats = await getDashboardStats();
        if (!stats) return;

        const fmt = (n) => {
            if (n == null) return '۰';
            let s = n.toString();
            let p = s.split('.');
            p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
            return toPersianDigits(p.join('.'));
        };

        const map = {
            totalCustomers: stats.total_customers,
            totalInteractions: stats.today_interactions,
            activeOpportunities: stats.active_opportunities,
            wonOpportunities: stats.won_opportunities,
            proformaCount: stats.proforma_count,
            monthlySales: stats.monthly_sales,
            todayCalls: stats.today_calls,
            totalOpportunitiesValue: stats.total_opportunities_value
        };

        for (const [key, val] of Object.entries(map)) {
            const el = document.getElementById(key);
            if (el) el.textContent = fmt(val || 0);
        }
    } catch (error) {
        console.error('❌ خطا در آمار:', error);
        toast.error('خطا در دریافت آمار');
    }
}

// ============================================
// ✅ ویجت ۱: تسک‌های عقب‌افتاده
// ============================================

// ============================================
// ✅ ویجت ۱: تسک‌های عقب‌افتاده (ساختار مرتب)
// ============================================

async function loadOverdueTasksWidget() {
    const container = document.getElementById('overdueTasksContent');
    if (!container) return;

    try {
        const data = await getTodayTasks();
        const allTasks = data.tasks || [];
        const todayNum = getTodayJalaliNum();
        
        // فیلتر تسک‌های عقب‌افتاده
        const overdueTasks = allTasks.filter(task => {
            if (task.status === 'completed') return false;
            if (!task.due_date) return false;
            return dateStrToNum(task.due_date) < todayNum;
        }).sort((a, b) => dateStrToNum(a.due_date) - dateStrToNum(b.due_date));

        if (overdueTasks.length === 0) {
            container.innerHTML = `
                <div style="text-align:center;padding:24px 10px;color:#6C7293;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;">
                    <div style="font-size:32px;margin-bottom:6px;">✅</div>
                    <div style="font-size:13px;">تسک عقب‌افتاده‌ای وجود ندارد</div>
                </div>
            `;
            return;
        }

        let html = '';
        overdueTasks.slice(0, 10).forEach(task => {
            const daysOverdue = getDaysOverdue(task.due_date);
            const customerName = task.customer_name || 'مشتری ناشناس';
            const icon = taskTypeIcons[task.type] || 'fa-tasks';
            const priority = taskPriorityMap[task.priority] || taskPriorityMap[3];

            html += `
                <div class="overdue-task-item" style="
                    background:rgba(255,255,255,0.03);
                    border-radius:10px;
                    padding:10px 12px;
                    cursor:pointer;
                    transition:all 0.25s ease;
                    display:flex;
                    gap:10px;
                    align-items:stretch;
                ">
                    <!-- نقطه قرمز -->
                    <span style="
                        color:#F44336;
                        font-size:14px;
                        line-height:1.3;
                        flex-shrink:0;
                        align-content: center;
                    ">●</span>
                    
                    <!-- محتوای کارت -->
                    <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;">
                        
                        <!-- ردیف ۱: عنوان + برچسب تأخیر -->
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                            <div style="
                                color:#FFFFFF;
                                font-size:12.5px;
                                font-weight:600;
                                overflow:hidden;
                                text-overflow:ellipsis;
                                white-space:nowrap;
                                flex:1;
                                min-width:0;
                            ">
                                ${escapeHtml(task.title)}
                            </div>
                            <span style="
                                background:rgba(244,67,54,0.15);
                                color:#F44336;
                                font-size:10px;
                                font-weight:700;
                                padding:2px 8px;
                                border-radius:8px;
                                flex-shrink:0;
                                white-space:nowrap;
                            ">
                                ${toPersianDigits(daysOverdue)} روز تاخیر
                            </span>
                        </div>
                        
                        <!-- ردیف ۲: مشتری + نوع -->
                        <div style="display:flex;align-items:center;gap:10px;font-size:10.5px;">
                            <span style="color:#A0A5D0;display:flex;align-items:center;gap:4px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                                <i class="fas fa-user" style="color:#6366F1;font-size:9px;flex-shrink:0;"></i>
                                ${escapeHtml(customerName)}
                            </span>
                            <span style="color:#6C7293;display:flex;align-items:center;gap:4px;flex-shrink:0;">
                                <i class="fas ${icon}" style="color:#2196F3;font-size:9px;"></i>
                                ${escapeHtml(task.type)}
                            </span>
                        </div>
                        
                        <!-- ردیف ۳: تاریخ موعد + اولویت -->
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10px;">
                            <span style="color:#6C7293;display:flex;align-items:center;gap:4px;">
                                <i class="fas fa-calendar-alt" style="font-size:9px;"></i>
                                ${task.due_date}
                            </span>
                        </div>
                        
                    </div>
                </div>
            `;
        });

        if (overdueTasks.length > 10) {
            html += `
                <div style="text-align:center;color:#6C7293;font-size:11px;padding:6px;">
                    و ${toPersianDigits(overdueTasks.length - 10)} مورد دیگر...
                </div>
            `;
        }

        container.innerHTML = html;

        // افکت هاور
        container.querySelectorAll('.overdue-task-item').forEach(item => {
            item.addEventListener('mouseenter', function() {
                this.style.background = 'rgba(244,67,54,0.08)';
                this.style.transform = 'translateX(-2px)';
            });
            item.addEventListener('mouseleave', function() {
                this.style.background = 'rgba(255,255,255,0.03)';
                this.style.transform = 'translateX(0)';
            });
            item.addEventListener('click', function() {
                document.querySelector('[data-page="today-followups"]')?.click();
            });
        });

    } catch (error) {
        console.error('❌ loadOverdueTasksWidget:', error);
        container.innerHTML = '<div style="color:#6C7293;text-align:center;padding:20px;font-size:12px;">خطا در بارگذاری</div>';
    }
}

// ============================================
// ✅ ویجت ۲: پیگیری‌های امروز (خلاصه)
// ============================================

async function loadTodayFollowupsWidget() {
    const container = document.getElementById('todayFollowupsContent');
    const countEl = document.getElementById('todayFollowupsCount');
    if (!container) return;

    try {
        const data = await getTodayTasks();
        const allTasks = data.tasks || [];
        
        const todayNum = getTodayJalaliNum();
        
        // ✅ فیلتر تسک‌های امروز (نه عقب‌افتاده، نه انجام شده)
        const todayTasks = allTasks.filter(task => {
            if (task.status === 'completed') return false;
            if (!task.due_date) {
                // اگر یادآور امروز است
                if (task.reminder) return dateStrToNum(task.reminder) === todayNum;
                return false;
            }
            return dateStrToNum(task.due_date) === todayNum;
        }).sort((a, b) => b.priority - a.priority);

        if (countEl) countEl.textContent = toPersianDigits(todayTasks.length);

        if (todayTasks.length === 0) {
            container.innerHTML = `
                <div style="text-align:center;padding:24px 10px;color:#6C7293;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;">
                    <div style="font-size:32px;margin-bottom:6px;">📅</div>
                    <div style="font-size:13px;">پیگیری برای امروز ندارید</div>
                    <div style="font-size:11px;color:#4A4D6A;margin-top:4px;">از صفحه مشتریان تسک بسازید</div>
                </div>
            `;
            return;
        }

        let html = '';
        todayTasks.slice(0, 10).forEach(task => {
            const priority = taskPriorityMap[task.priority] || taskPriorityMap[3];
            const icon = taskTypeIcons[task.type] || 'fa-tasks';
            const customerName = task.customer_name || 'مشتری ناشناس';

            html += `
                <div style="
                    background:rgba(99,102,241,0.05);
                    border:1px solid rgba(99,102,241,0.2);
                    border-radius:8px;
                    padding:8px 10px;
                    cursor:pointer;
                    transition:all 0.3s ease;
                    border-right:3px solid #6366F1;
                " onclick="document.querySelector('[data-page=&quot;today-followups&quot;]')?.click();">
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span style="background:${priority.bg};color:${priority.color};font-size:10px;font-weight:600;padding:1px 8px;border-radius:8px;">
                            ${priority.label}
                        </span>
                        <span style="color:#FFFFFF;font-size:12px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                            ${escapeHtml(task.title)}
                        </span>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;margin-top:4px;font-size:10px;color:#6C7293;">
                        <span><i class="fas ${icon}" style="color:#6366F1;margin-left:3px;"></i>${escapeHtml(task.type)}</span>
                        <span><i class="fas fa-user" style="margin-left:3px;"></i>${escapeHtml(customerName)}</span>
                        ${task.reminder ? `<span style="color:#FF9800;"><i class="fas fa-bell" style="margin-left:3px;"></i>${task.reminder}</span>` : ''}
                    </div>
                </div>
            `;
        });

        if (todayTasks.length > 10) {
            html += `
                <div style="text-align:center;color:#6C7293;font-size:11px;padding:6px;">
                    و ${toPersianDigits(todayTasks.length - 10)} مورد دیگر...
                </div>
            `;
        }

        container.innerHTML = html;

    } catch (error) {
        console.error('❌ loadTodayFollowupsWidget:', error);
        container.innerHTML = '<div style="color:#6C7293;text-align:center;padding:20px;font-size:12px;">خطا در بارگذاری</div>';
    }
}

// ============================================
// ✅ ویجت ۳: قیف فروش بصری
// ============================================

async function loadFunnelWidget() {
    const container = document.getElementById('funnelWidgetContent');
    if (!container) return;

    try {
        const response = await fetch('/api/funnel/stats');
        if (!response.ok) throw new Error('خطا در دریافت قیف فروش');
        const stats = await response.json();

        const stages = [
            { id: 'جدید', label: 'جدید', color: '#6366F1', icon: 'fa-user-plus' },
            { id: 'تماس اولیه', label: 'تماس اولیه', color: '#2196F3', icon: 'fa-phone' },
            { id: 'نیازسنجی شده', label: 'نیازسنجی', color: '#00BCD4', icon: 'fa-clipboard-list' },
            { id: 'پیگیری', label: 'پیگیری', color: '#9C27B0', icon: 'fa-clock' },
            { id: 'پیش فاکتور ارسال شده', label: 'پیش‌فاکتور', color: '#FF9800', icon: 'fa-file-invoice' },
            { id: 'در انتظار پرداخت', label: 'انتظار پرداخت', color: '#FFC107', icon: 'fa-hourglass-half' },
            { id: 'فروش موفق', label: 'فروش موفق', color: '#4CAF50', icon: 'fa-trophy' },
            { id: 'باخت', label: 'باخت', color: '#F44336', icon: 'fa-times-circle' }
        ];

        const totalAll = stages.reduce((sum, s) => sum + (stats[s.id]?.count || 0), 0);
        const maxCount = Math.max(...stages.map(s => stats[s.id]?.count || 0), 1);

        let html = '<div style="display:flex;flex-direction:column;gap:5px;width:100%;">';

        stages.forEach((stage, index) => {
            const count = stats[stage.id]?.count || 0;
            const totalValue = stats[stage.id]?.total || 0;
            const percent = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
            const overallPercent = totalAll > 0 ? Math.round((count / totalAll) * 100) : 0;

            // رنگ‌های ویژه برای فروش موفق و باخت
            const isWon = stage.id === 'فروش موفق';
            const isLost = stage.id === 'باخت';
            const barColor = isWon ? 'linear-gradient(90deg, #4CAF50, #388E3C)' :
                             isLost ? 'linear-gradient(90deg, #F44336, #D32F2F)' :
                             `linear-gradient(90deg, ${stage.color}, ${stage.color}cc)`;

            html += `
                <div style="display:flex;align-items:center;gap:8px;">
                    <span style="color:${stage.color};width:18px;text-align:center;font-size:12px;flex-shrink:0;">
                        <i class="fas ${stage.icon}"></i>
                    </span>
                    <span style="color:#A0A5D0;font-size:11px;width:90px;flex-shrink:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                        ${stage.label}
                    </span>
                    <div style="flex:1;height:22px;background:rgba(255,255,255,0.03);border-radius:5px;overflow:hidden;position:relative;">
                        <div style="
                            width:${percent}%;
                            height:100%;
                            background:${barColor};
                            border-radius:5px;
                            transition:width 0.6s ease;
                            min-width:${count > 0 ? '20px' : '0'};
                        "></div>
                    </div>
                    <span style="color:#FFFFFF;font-size:12px;font-weight:700;width:28px;text-align:left;flex-shrink:0;">
                        ${toPersianDigits(count)}
                    </span>
                    <span style="color:#6C7293;font-size:10px;width:34px;text-align:left;flex-shrink:0;">
                        ${toPersianDigits(overallPercent)}%
                    </span>
                </div>
            `;
        });

        html += '</div>';

        // ✅ آمار پایین قیف
        const wonCount = stats['فروش موفق']?.count || 0;
        const lostCount = stats['باخت']?.count || 0;
        const wonValue = stats['فروش موفق']?.total || 0;
        const conversionRate = totalAll > 0 ? Math.round((wonCount / totalAll) * 100) : 0;

        html += `
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid rgba(30,33,48,0.5);">
                <div style="text-align:center;">
                    <div style="color:#6C7293;font-size:10px;">نرخ تبدیل</div>
                    <div style="color:#4CAF50;font-size:16px;font-weight:700;">${toPersianDigits(conversionRate)}%</div>
                </div>
                <div style="text-align:center;">
                    <div style="color:#6C7293;font-size:10px;">ارزش فروش موفق</div>
                    <div style="color:#4CAF50;font-size:14px;font-weight:700;">${toPersianDigits(formatNumber(wonValue))}</div>
                </div>
                <div style="text-align:center;">
                    <div style="color:#6C7293;font-size:10px;">باخت</div>
                    <div style="color:#F44336;font-size:16px;font-weight:700;">${toPersianDigits(lostCount)}</div>
                </div>
            </div>
        `;

        container.innerHTML = html;

    } catch (error) {
        console.error('❌ loadFunnelWidget:', error);
        container.innerHTML = '<div style="color:#6C7293;text-align:center;padding:20px;font-size:12px;">خطا در بارگذاری</div>';
    }
}

// ============================================
// دکمه افزودن یادداشت جدید
// ============================================
function setupAddNoteButton() {
    const addBtn = document.getElementById('dailyAddNote');
    if (addBtn) {
        const newAddBtn = addBtn.cloneNode(true);
        addBtn.parentNode.replaceChild(newAddBtn, addBtn);
        
        newAddBtn.addEventListener('click', function(e) {
            e.preventDefault();
            
            if (typeof window.calOpenNew === 'function') {
                const today = getTodayJalali();
                window.calOpenNew(today);
            } else {
                toast.error('تابع تقویم هنوز بارگذاری نشده است. لطفاً ابتدا صفحه تقویم را باز کنید.');
                const calendarMenuItem = document.querySelector('[data-page="calendar"]');
                if (calendarMenuItem) calendarMenuItem.click();
            }
        });
    }
}

// ============================================
// توابع کمکی تاریخ
// ============================================

function toPersianDigits(num) {
    if (num === undefined || num === null) return '';
    return num.toString().replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);
}

function formatNumber(num) {
    if (num === undefined || num === null) return '۰';
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function getTodayJalali() {
    const now = new Date();
    const j = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    return `${j.year}/${String(j.month).padStart(2, '0')}/${String(j.day).padStart(2, '0')}`;
}

function getTodayJalaliNum() {
    const now = new Date();
    const j = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    return parseInt(`${j.year}${String(j.month).padStart(2, '0')}${String(j.day).padStart(2, '0')}`);
}

function dateStrToNum(dateStr) {
    if (!dateStr) return 0;
    const cleaned = dateStr.replace(/[\/\-]/g, '');
    return parseInt(cleaned) || 0;
}

function gregorianToJalali(gy, gm, gd) {
    const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    const gy2 = (gm > 2) ? gy + 1 : gy;
    let days = 355666 + (365 * gy) + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + g_d_m[gm - 1];
    let jy = -1595 + (33 * Math.floor(days / 12053));
    days %= 12053;
    jy += 4 * Math.floor(days / 1461);
    days %= 1461;
    if (days > 365) {
        jy += Math.floor((days - 1) / 365);
        days = (days - 1) % 365;
    }
    let jm, jd;
    if (days < 186) {
        jm = 1 + Math.floor(days / 31);
        jd = 1 + (days % 31);
    } else {
        jm = 7 + Math.floor((days - 186) / 30);
        jd = 1 + ((days - 186) % 30);
    }
    return { year: jy, month: jm, day: jd };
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

function getDaysOverdue(dueDateStr) {
    if (!dueDateStr) return 0;
    const todayNum = getTodayJalaliNum();
    const dueNum = dateStrToNum(dueDateStr);
    if (dueNum >= todayNum) return 0;
    
    const dueParts = dueDateStr.split('/').map(Number);
    const todayParts = getTodayJalali().split('/').map(Number);
    if (dueParts.length !== 3 || todayParts.length !== 3) return 0;
    if (dueParts.some(isNaN) || todayParts.some(isNaN)) return 0;
    
    const [gy1, gm1, gd1] = jalaliToGregorian(dueParts[0], dueParts[1], dueParts[2]);
    const [gy2, gm2, gd2] = jalaliToGregorian(todayParts[0], todayParts[1], todayParts[2]);
    const d1 = new Date(gy1, gm1 - 1, gd1);
    const d2 = new Date(gy2, gm2 - 1, gd2);
    const diffTime = Math.abs(d2 - d1);
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

// ============================================
// یادداشت‌های روزانه (بدون تغییر)
// ============================================

export async function loadDailyNotes() {
    const container = document.getElementById('dailyNotesContent');
    if (!container) return;
    
    try {
        const tasks = await getCalendarToday();
        
        if (!tasks || tasks.length === 0) {
            container.innerHTML = `
                <div style="text-align:center;padding:20px 10px;color:#6C7293;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;min-height:100px;">
                    <div style="font-size:32px;margin-bottom:6px;">📝</div>
                    <div style="font-size:13px;">امروز یادداشتی ندارید</div>
                    <div style="font-size:11px;color:#4A4D6A;margin-top:4px;">از دکمه پایین برای افزودن استفاده کنید</div>
                </div>
            `;
            return;
        }
        
        let html = '';
        tasks.forEach(task => {
            const p = calPriorities[task.priority] || calPriorities[3];
            const isDone = task.is_done == 1;
            const doneClass = isDone ? 'pe-daily-done' : '';
            html += `
                <div class="pe-daily-item" data-task-id="${task.id}" style="border-right:3px solid ${p.color};padding:8px 10px;margin-bottom:6px;">
                    <div style="display:flex;align-items:center;gap:10px;width:100%;">
                        <input type="checkbox" class="pe-daily-checkbox" data-task-id="${task.id}" ${isDone ? 'checked' : ''} style="width:16px;height:16px;cursor:pointer;accent-color:#4CAF50;flex-shrink:0;">
                        <div class="pe-daily-content" style="flex:1;cursor:pointer;min-width:0;">
                            <div class="pe-daily-title ${doneClass}" style="color:${p.color};font-size:13px;font-weight:600;">${escapeHtml(task.task_title)}</div>
                            <div class="pe-daily-preview" style="font-size:11px;color:#6C7293;margin-top:2px;">${escapeHtml(task.task_content || '')}</div>
                        </div>
                        <button class="pe-daily-delete" data-task-id="${task.id}" title="حذف" style="background:none;border:none;color:#666;font-size:13px;cursor:pointer;padding:2px 6px;border-radius:6px;flex-shrink:0;transition:all 0.2s;">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;

        container.querySelectorAll('.pe-daily-content').forEach(el => {
            el.addEventListener('click', function() {
                const item = this.closest('.pe-daily-item');
                const taskId = parseInt(item.dataset.taskId);
                if (taskId && window.calOpenDetail) {
                    window.calOpenDetail(taskId);
                }
            });
        });

        container.querySelectorAll('.pe-daily-checkbox').forEach(checkbox => {
            checkbox.addEventListener('change', async function() {
                const taskId = parseInt(this.dataset.taskId);
                const isChecked = this.checked;
                const item = this.closest('.pe-daily-item');
                const titleEl = item.querySelector('.pe-daily-title');
                
                if (isChecked) titleEl.classList.add('pe-daily-done');
                else titleEl.classList.remove('pe-daily-done');
                
                try {
                    await toggleCalendarTask(taskId, isChecked);
                    await loadDailyNotes();
                } catch (error) {
                    this.checked = !isChecked;
                    if (isChecked) titleEl.classList.remove('pe-daily-done');
                    else titleEl.classList.add('pe-daily-done');
                    toast.error('خطا در تغییر وضعیت');
                }
            });
        });

        container.querySelectorAll('.pe-daily-delete').forEach(btn => {
            btn.addEventListener('click', async function(e) {
                e.stopPropagation();
                const taskId = parseInt(this.dataset.taskId);
                if (!confirm('آیا از حذف این یادداشت مطمئن هستید؟')) return;
                try {
                    await deleteCalendarTask(taskId);
                    await loadDailyNotes();
                    toast.success('یادداشت با موفقیت حذف شد');
                } catch (error) {
                    toast.error('خطا در حذف یادداشت');
                }
            });
        });
        
    } catch (error) {
        console.error('❌ loadDailyNotes:', error);
        container.innerHTML = '<div style="text-align:center;color:#6C7293;padding:20px;font-size:13px;">خطا در بارگذاری</div>';
    }
}

async function loadSalesTargetWidget() {
    const container = document.getElementById('salesTargetContent');
    if (!container) return;
    try {
        // ✅ اگر مدیر کل است، فقط کسانی که به تارگت رسیدند را نشان بده
        if (auth.isAdmin) {
            const res = await fetch('/api/dashboard/targets/achieved', {
                headers: auth.getHeaders()
            });
            if (!res.ok) {
                // ✅ دریافت و نمایش دقیق متن خطا از سمت سرور پایتون
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || `خطای سرور (کد ${res.status})`);
            }
            const data = await res.json();

            // حالت ۱: اصلاً تارگتی برای کسی تعریف نشده است
            if (!data.has_any_target) {
                container.innerHTML = `
                    <div style="text-align:center;padding:24px 10px;color:#6C7293;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;">
                        <div style="font-size:32px;margin-bottom:6px;">🎯</div>
                        <div style="font-size:13px;">تارگتی برای کسی تعریف نکردید</div>
                        <div style="font-size:11px;color:#4A4D6A;margin-top:4px;">از بخش تنظیمات کاربران تارگت را ثبت کنید</div>
                    </div>`;
                return;
            }

            // حالت ۲: تارگت تعریف شده اما هنوز کسی به آن نرسیده است
            if (data.users.length === 0) {
                container.innerHTML = `
                    <div style="text-align:center;padding:24px 10px;color:#6C7293;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;">
                        <div style="font-size:32px;margin-bottom:6px;">⏳</div>
                        <div style="font-size:13px;">هنوز کسی به تارگت نرسیده است</div>
                        <div style="font-size:11px;color:#4A4D6A;margin-top:4px;">عملکرد کاربران در حال بررسی است</div>
                    </div>`;
                return;
            }

            // حالت ۳: نمایش لیست کسانی که به تارگت رسیده‌اند
            let usersHtml = data.users.map(u => `
                <div style="background:rgba(16,185,129,0.06);border:1px solid rgba(16,185,129,0.2);border-radius:10px;padding:12px;margin-bottom:10px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                        <span style="color:#FFFFFF;font-size:13px;font-weight:700;">${u.full_name}</span>
                        <span style="color:#4CAF50;font-size:11px;font-weight:700;">${toPersianDigits(u.percent)}٪</span>
                    </div>
                    <div style="height:7px;background:rgba(255,255,255,0.05);border-radius:4px;overflow:hidden;margin-bottom:6px;">
                        <div style="width:${Math.min(u.percent, 100)}%;height:100%;background:#4CAF50;border-radius:4px;transition:width .6s ease;"></div>
                    </div>
                    <div style="display:flex;justify-content:space-between;font-size:10.5px;color:#6C7293;">
                        <span>تارگت: ${toPersianDigits(formatNumber(u.target))}</span>
                        <span style="color:#4CAF50;">محقق‌شده: ${toPersianDigits(formatNumber(u.achieved))}</span>
                    </div>
                </div>
            `).join('');

            container.innerHTML = `
                <div style="max-height:300px;overflow-y:auto;padding-left:4px;">
                    ${usersHtml}
                </div>
            `;
            return;
        }

        // ✅ برای مدیر و بازاریاب، همان منطق قبلی (نمایش تارگت شخصی)
        const res = await fetch('/api/dashboard/target');
        if (!res.ok) throw new Error('خطا در دریافت تارگت');
        const t = await res.json();

        if (!t.has_target) {
            container.innerHTML = `
                <div style="text-align:center;padding:24px 10px;color:#6C7293;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;">
                    <div style="font-size:32px;margin-bottom:6px;">🎯</div>
                    <div style="font-size:13px;">تارگتی تعیین نشده</div>
                    <div style="font-size:11px;color:#4A4D6A;margin-top:4px;">از بخش کاربران تارگت را ثبت کنید</div>
                </div>`;
            return;
        }

        const map = {
            achieved: { c: '#4CAF50', txt: '🎉 تارگت محقق شد' },
            on_track: { c: '#6366F1', txt: '✅ در مسیر تارگت' },
            behind:   { c: '#FF9800', txt: '⚠️ عقب‌تر از زمان' },
            expired:  { c: '#F44336', txt: '⛔ مهلت تمام شد' }
        };
        const s = map[t.status] || map.on_track;
        const ap = t.amount_percent;
        const barColor = ap >= 100 ? '#4CAF50' : ap >= 50 ? '#6366F1' : '#FF9800';

        let timeHtml = '';
        if (t.target_date) {
            const left = t.days_left;
            const tp = t.time_percent;
            const tColor = left < 0 ? '#F44336' : left <= 7 ? '#FF9800' : '#2196F3';
            const leftTxt = left < 0
                ? `${toPersianDigits(Math.abs(left))} روز گذشته`
                : `${toPersianDigits(left)} روز مانده`;
            timeHtml = `
                <div style="margin-top:2px;">
                    <div style="display:flex;justify-content:space-between;font-size:10.5px;margin-bottom:4px;">
                        <span style="color:#6C7293;"><i class="fas fa-hourglass-half" style="margin-left:4px;"></i>زمان سپری‌شده</span>
                        <span style="color:${tColor};font-weight:700;">${leftTxt}</span>
                    </div>
                    ${tp !== null ? `
                    <div style="height:7px;background:rgba(255,255,255,0.05);border-radius:4px;overflow:hidden;">
                        <div style="width:${tp}%;height:100%;background:${tColor};border-radius:4px;transition:width .6s ease;"></div>
                    </div>
                    <div style="display:flex;justify-content:space-between;font-size:9.5px;color:#4A4D6A;margin-top:3px;">
                        <span>${t.target_start || '-'}</span>
                        <span>${toPersianDigits(tp)}٪</span>
                        <span>${t.target_date}</span>
                    </div>` : `<div style="font-size:10px;color:#4A4D6A;">مهلت: ${t.target_date}</div>`}
                </div>`;
        }

        container.innerHTML = `
            <div style="background:rgba(16,185,129,0.06);border:1px solid rgba(16,185,129,0.2);border-radius:10px;padding:10px 12px;">
                <div style="color:#6C7293;font-size:10.5px;">مبلغ تارگت</div>
                <div style="color:#FFFFFF;font-size:17px;font-weight:700;margin-top:2px;">
                    ${toPersianDigits(formatNumber(t.target))} <span style="font-size:11px;font-weight:400;color:#6C7293;">تومان</span>
                </div>
            </div>

            <div>
                <div style="display:flex;justify-content:space-between;font-size:10.5px;margin-bottom:4px;">
                    <span style="color:#6C7293;">محقق‌شده</span>
                    <span style="color:${barColor};font-weight:700;">${toPersianDigits(t.amount_percent_raw)}٪</span>
                </div>
                <div style="height:9px;background:rgba(255,255,255,0.05);border-radius:5px;overflow:hidden;">
                    <div style="width:${ap}%;height:100%;background:linear-gradient(90deg,${barColor},${barColor}bb);border-radius:5px;transition:width .6s ease;"></div>
                </div>
                <div style="display:flex;justify-content:space-between;font-size:10px;color:#6C7293;margin-top:4px;">
                    <span style="color:#4CAF50;">${toPersianDigits(formatNumber(t.achieved))}</span>
                    <span>باقی‌مانده: ${toPersianDigits(formatNumber(t.remaining))}</span>
                </div>
            </div>

            ${timeHtml}

            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:auto;padding-top:6px;border-top:1px solid rgba(30,33,48,0.5);">
                <span style="color:${s.c};font-size:11px;font-weight:600;">${s.txt}</span>
                <span style="color:#4A4D6A;font-size:10px;">${toPersianDigits(t.invoice_count)} فاکتور</span>
            </div>`;
    } catch (e) {
        console.error('❌ loadSalesTargetWidget:', e);
        container.innerHTML = '<div style="color:#6C7293;text-align:center;padding:20px;font-size:12px;">خطا در بارگذاری تارگت</div>';
    }
}

document.addEventListener('refreshDailyNotes', async function() {
    await loadDailyNotes();
});