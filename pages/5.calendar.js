// js/pages/Calendar.js
'use strict';

import { getCalendarTasks, getCalendarToday, getCalendarTask, saveCalendarTask, deleteCalendarTask, toggleCalendarTask } from '../js/api.js';
import { toast, Modal, setupAllDatepickers } from '../js/components.js';

let calYear, calMonth, calTasks = [];
const calMonths = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const calPriorities = {
    5: { name: 'بحرانی', color: '#8B0000' },
    4: { name: 'خیلی مهم', color: '#D32F2F' },
    3: { name: 'مهم', color: '#FF9800' },
    2: { name: 'معمولی', color: '#4CAF50' },
    1: { name: 'کم اهمیت', color: '#9E9E9E' }
};

// ✅ متغیر برای جلوگیری از اتصال چندباره رویداد
let isCalendarFormBound = false;

function ensureCalendarFormListener() {
    if (isCalendarFormBound) return;
    
    const form = document.getElementById('calNoteForm');
    if (form) {
        // استفاده از cloneNode برای پاک کردن لیسنرهای احتمالی قبلی
        const newForm = form.cloneNode(true);
        form.parentNode.replaceChild(newForm, form);
        
        newForm.addEventListener('submit', async function(e) {
            e.preventDefault(); // ✅ جلوگیری قطعی از رفرش صفحه
            e.stopPropagation();
            
            const id = parseInt(document.getElementById('calNoteId').value);
            const title = document.getElementById('calNoteTitle').value.trim();
            const date = document.getElementById('calNoteDate').value.trim();
            const priority = parseInt(document.getElementById('calNotePriority').value);
            const content = document.getElementById('calNoteContent').value.trim();
            
            if (!title) { toast.error('عنوان الزامی است'); return; }
            if (!date) { toast.error('تاریخ الزامی است'); return; }
            
            const btn = this.querySelector('.btn-save');
            const orig = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ذخیره...';
            
            try {
                const result = await saveCalendarTask({ id, title, date, priority, content });
                console.log('ذخیره شد:', result);
                
                calCloseModal();
                
                // ✅ اصلاح مهم: فقط اگر متغیرهای تقویم مقدار داشته باشند (یعنی صفحه تقویم لود شده باشد) آن را رفرش کن
                if (typeof calLoadData === 'function' && calYear !== undefined) {
                    await calLoadData();
                }
                
                // ✅ به‌روزرسانی خودکار ویجت داشبورد (همیشه اجرا می‌شود اگر ویجت وجود داشته باشد)
                await refreshDashboardNotes();
                
                toast.success(id === 0 ? 'یادداشت ثبت شد' : 'یادداشت ویرایش شد');
            } catch (e) { 
                console.error('❌ خطا در ذخیره:', e);
                toast.error('❌ خطا در ذخیره: ' + e.message); 
            } finally { 
                btn.disabled = false; 
                btn.innerHTML = orig; 
            }
        });
        isCalendarFormBound = true;
    }
}

function getTodayJalali() {
    const now = new Date();
    const j = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    return `${j.year}/${String(j.month).padStart(2, '0')}/${String(j.day).padStart(2, '0')}`;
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

// ============================================
// ✅ تعریف توابع مودال - قبل از هر چیز
// ============================================

function calOpenNew(date) {
    const modal = document.getElementById('calNoteModal');
    if (!modal) { 
        toast.error('مودال تقویم یافت نشد! لطفاً صفحه را Refresh کنید.');
        return; 
    }

    ensureCalendarFormListener();
    
    // ✅ همیشه یک نمونه جدید از Modal بساز
    if (window.calModalManager) {
        try { 
            window.calModalManager.destroy(); 
        } catch(e) {}
    }
    window.calModalManager = new Modal('calNoteModal');
    
    document.getElementById('calModalTitle').textContent = 'یادداشت جدید';
    document.getElementById('calNoteId').value = '0';
    document.getElementById('calNoteTitle').value = '';
    document.getElementById('calNoteDate').value = date || getTodayJalali();
    document.getElementById('calNotePriority').value = '3';
    document.getElementById('calNoteContent').value = '';
    document.getElementById('calDeleteBtn').style.display = 'none';
    document.getElementById('calSubmitText').textContent = 'ذخیره یادداشت';
    
    // راه‌اندازی دیت‌پیکر
    setTimeout(() => {
        setupAllDatepickers(modal);
    }, 50);
    
    window.calModalManager.open();
}

function calCloseModal() {
    if (window.calModalManager) window.calModalManager.close();
}

async function calOpenDetail(id) {
    if (!id) { toast.error('شناسه یادداشت نامعتبر است'); return; }
    try {
        const task = await getCalendarTask(id);
        if (!task) { toast.error('یادداشت یافت نشد'); return; }
        const modal = document.getElementById('calDetailModal');
        if (!modal) { 
            toast.error('مودال جزئیات یافت نشد! لطفاً صفحه را Refresh کنید.');
            return; 
        }
        if (!window.calDetailModalManager || window.calDetailModalManager.modal !== modal) {
            if (window.calDetailModalManager) {
                try { window.calDetailModalManager.destroy(); } catch(e) {}
            }
            window.calDetailModalManager = new Modal('calDetailModal');
        }
        const p = calPriorities[task.priority] || calPriorities[3];
        document.getElementById('calDetailContent').innerHTML = `
            <div class="cal-detail-title" style="color:${p.color}">${escapeHtml(task.task_title)}</div>
            <div class="cal-detail-done ${task.is_done ? 'is-done' : ''}" id="calDetailDoneBox">
                <label>
                    <input type="checkbox" id="calDetailCheck" ${task.is_done ? 'checked' : ''}>
                    <div>
                        <div class="done-label">تکمیل شده</div>
                        <div class="done-status" id="calDetailStatus">${task.is_done ? '✅ انجام شده' : '⏳ انجام نشده'}</div>
                    </div>
                </label>
            </div>
            <div class="cal-detail-meta">
                <div><strong>تاریخ:</strong> ${task.jalali_date}</div>
                <div><strong>اولویت:</strong> <span style="color:${p.color}">${p.name}</span></div>
            </div>
            <div class="cal-detail-text">${escapeHtml(task.task_content) || 'توضیحاتی وارد نشده'}</div>
            <div class="cal-detail-actions">
                <button class="btn-cancel" onclick="window.calCloseDetail()">بستن</button>
                <button class="btn-edit" onclick="window.calEditTask(${task.id})" style="background:#6366F1;color:white;border:none;padding:10px 24px;border-radius:10px;font-weight:600;cursor:pointer;"><i class="fas fa-edit"></i> ویرایش</button>
                <button class="btn-delete" onclick="window.calDeleteTaskConfirm(${task.id})" style="background:#EF4444;color:white;border:none;padding:10px 24px;border-radius:10px;font-weight:600;cursor:pointer;"><i class="fas fa-trash"></i> حذف</button>
            </div>
        `;
        window.calDetailModalManager.open();

        const checkBox = document.getElementById('calDetailCheck');
        if (checkBox) {
            const newCheckBox = checkBox.cloneNode(true);
            checkBox.parentNode.replaceChild(newCheckBox, checkBox);
            newCheckBox.addEventListener('change', async function() {
                const checked = this.checked;
                const box = document.getElementById('calDetailDoneBox');
                const status = document.getElementById('calDetailStatus');
                if (checked) { box.classList.add('is-done'); status.textContent = '✅ انجام شده'; }
                else { box.classList.remove('is-done'); status.textContent = '⏳ انجام نشده'; }
                try {
                    await toggleCalendarTask(task.id, checked);
                    await calLoadData();
                    await refreshDashboardNotes(); // ✅ اضافه کنید
                } catch (e) {
                    this.checked = !checked;
                    if (checked) { box.classList.remove('is-done'); status.textContent = '⏳ انجام نشده'; }
                    else { box.classList.add('is-done'); status.textContent = '✅ انجام شده'; }
                    toast.error('خطا در تغییر وضعیت');
                }
            });
        }
    } catch (error) {
        console.error('❌ calOpenDetail error:', error);
        toast.error('خطا در دریافت جزئیات');
    }
}

function calCloseDetail() {
    if (window.calDetailModalManager) window.calDetailModalManager.close();
}

async function calEditTask(id) {
    calCloseDetail();
    await new Promise(resolve => setTimeout(resolve, 350));
    try {
        const task = await getCalendarTask(id);
        if (!task) { toast.error('یادداشت یافت نشد'); return; }
        const modal = document.getElementById('calNoteModal');
        if (!modal) { toast.error('مودال تقویم یافت نشد'); return; }

        ensureCalendarFormListener();

        if (!window.calModalManager || window.calModalManager.modal !== modal) {
            if (window.calModalManager) window.calModalManager.destroy();
            window.calModalManager = new Modal('calNoteModal');
        }
        document.getElementById('calModalTitle').textContent = 'ویرایش یادداشت';
        document.getElementById('calNoteId').value = task.id;
        document.getElementById('calNoteTitle').value = task.task_title;
        document.getElementById('calNoteDate').value = task.jalali_date;
        document.getElementById('calNotePriority').value = task.priority;
        document.getElementById('calNoteContent').value = task.task_content || '';
        document.getElementById('calDeleteBtn').style.display = 'inline-block';
        document.getElementById('calSubmitText').textContent = 'ویرایش یادداشت';
        
        setTimeout(() => {
            setupAllDatepickers(modal);
        }, 50);
        
        window.calModalManager.open();
    } catch (e) {
        console.error(e);
        toast.error('خطا در دریافت اطلاعات');
    }
}

async function calDeleteTaskConfirm(id) {
    if (!confirm('آیا از حذف این یادداشت مطمئن هستید؟')) return;
    try {
        await deleteCalendarTask(id);
        calCloseDetail();
        await calLoadData();
        await refreshDashboardNotes();
        toast.success('یادداشت حذف شد');
    } catch (e) {
        console.error(e);
        toast.error('خطا در حذف');
    }
}

// ============================================
// ✅ ثبت توابع سراسری - در ابتدای برنامه
// ============================================

window.calOpenNew = calOpenNew;
window.calCloseModal = calCloseModal;
window.calOpenDetail = calOpenDetail;
window.calCloseDetail = calCloseDetail;
window.calEditTask = calEditTask;
window.calDeleteTaskConfirm = calDeleteTaskConfirm;
window.getTodayJalali = getTodayJalali;

// ============================================
// توابع اصلی صفحه تقویم
// ============================================

export async function loadCalendar(container) {
    try {
        const response = await fetch('/pages/5.calendar.html');
        if (!response.ok) throw new Error('صفحه تقویم یافت نشد');
        container.innerHTML = await response.text();
    } catch (error) {
        container.innerHTML = `<div style="text-align:center;padding:40px;color:#6C7293;">خطا در بارگذاری صفحه تقویم</div>`;
        return;
    }
    const now = new Date();
    const j = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    calYear = j.year;
    calMonth = j.month;
    await calLoadData();
    calBindEvents();
    setupAllDatepickers(container);
}

async function calLoadData() {
    calTasks = await getCalendarTasks(calYear, calMonth);
    calRender();
}

function calRender() {
    const container = document.getElementById('calDaysContainer');
    if (!container) return;
    const daysInMonth = getJalaliDaysInMonth(calYear, calMonth);
    const firstDay = getFirstDayOfWeek(calYear, calMonth);
    const now = new Date();
    const jToday = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const todayStr = `${jToday.year}/${String(jToday.month).padStart(2, '0')}/${String(jToday.day).padStart(2, '0')}`;
    let html = '';
    for (let i = 0; i < 42; i++) {
        const dayNum = i - firstDay + 1;
        const isCurrent = dayNum >= 1 && dayNum <= daysInMonth;
        const dateStr = isCurrent ? `${calYear}/${String(calMonth).padStart(2, '0')}/${String(dayNum).padStart(2, '0')}` : '';
        const isToday = dateStr === todayStr;
        html += `<div class="calendar-day ${!isCurrent ? 'other-month' : ''} ${isToday ? 'today' : ''}" data-date="${dateStr}">`;
        html += `<div class="calendar-day-num">${isCurrent ? toPersianDigits(dayNum) : ''}</div>`;
        if (isCurrent) {
            const dayTasks = calTasks.filter(t => t.jalali_date === dateStr);
            html += `<div class="calendar-day-tasks">`;
            dayTasks.slice(0, 3).forEach(task => {
                const p = calPriorities[task.priority] || calPriorities[3];
                const cls = task.is_done ? 'done' : '';
                html += `<div class="calendar-task ${cls}" style="border-right:3px solid ${p.color}" onclick="event.stopPropagation(); window.calOpenDetail(${task.id})">
                    ${task.is_done ? '' : ''} ${escapeHtml(task.task_title)}
                </div>`;
            });
            if (dayTasks.length > 3) {
                html += `<div class="calendar-task" style="background:none;color:#6366F1;font-weight:600;">+ ${dayTasks.length - 3} بیشتر</div>`;
            }
            html += `</div>`;
        }
        html += `</div>`;
    }
    container.innerHTML = html;
    document.getElementById('calMonthName').textContent = `${calMonths[calMonth - 1]} ${toPersianDigits(calYear)}`;
    document.querySelectorAll('.calendar-day:not(.other-month)').forEach(el => {
        el.addEventListener('click', () => { if (el.dataset.date) calOpenNew(el.dataset.date); });
    });
    calUpdateStats();
}

function getJalaliDaysInMonth(jy, jm) {
    const days = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29];
    const isLeap = [1, 5, 9, 13, 17, 22, 26, 30].includes(jy % 33);
    return (jm === 12 && isLeap) ? 30 : days[jm - 1];
}

function getFirstDayOfWeek(jy, jm) {
    let days = 0;
    const monthDays = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, 30, 29];
    const totalDays = monthDays.reduce((a, b, i) => a + (i < jm - 1 ? b : 0), 0) + 1;
    const gregDate = new Date(jy + 621, 2, 21);
    gregDate.setDate(gregDate.getDate() + totalDays - 1);
    return (gregDate.getDay() + 1) % 7;
}

function calUpdateStats() {
    const total = calTasks.length;
    const done = calTasks.filter(t => t.is_done).length;
    const high = calTasks.filter(t => t.priority >= 4).length;
    const progress = total > 0 ? Math.round((done / total) * 100) : 0;
    document.getElementById('statTotal').textContent = toPersianDigits(total);
    document.getElementById('statDone').textContent = toPersianDigits(done);
    document.getElementById('statProgress').textContent = toPersianDigits(progress) + '%';
    document.getElementById('statHigh').textContent = toPersianDigits(high);
}

// ============================================
// ✅ تابع به‌روزرسانی ویجت داشبورد
// ============================================

async function refreshDashboardNotes() {
    try {
        // بررسی اینکه آیا ویجت در صفحه وجود دارد
        const dailyNotesContent = document.getElementById('dailyNotesContent');
        if (!dailyNotesContent) return;
            
        // ایمپورت پویا برای جلوگیری از وابستگی دایره‌ای
        const { loadDailyNotes } = await import('../pages/1.dashboard.js');
        if (typeof loadDailyNotes === 'function') {
            await loadDailyNotes();
        } else {
            // اگر تابع export نشده، از روش دیگر استفاده می‌کنیم
            // یک رویداد سفارشی برای به‌روزرسانی ویجت
            document.dispatchEvent(new CustomEvent('refreshDailyNotes'));
        }
    } catch (error) {
        console.log('ℹ️ ویجت داشبورد در صفحه نیست یا خطا دارد:', error.message);
    }
}

function calBindEvents() {
    document.getElementById('calPrevMonth')?.addEventListener('click', () => {
        calMonth = calMonth === 1 ? 12 : calMonth - 1;
        if (calMonth === 12) calYear--;
        calLoadData();
    });
    document.getElementById('calNextMonth')?.addEventListener('click', () => {
        calMonth = calMonth === 12 ? 1 : calMonth + 1;
        if (calMonth === 1) calYear++;
        calLoadData();
    });
    document.getElementById('calAddNoteBtn')?.addEventListener('click', () => calOpenNew(getTodayJalali()));
    document.getElementById('calCloseModal')?.addEventListener('click', calCloseModal);
    document.getElementById('calCancelModal')?.addEventListener('click', calCloseModal);
    document.getElementById('calCloseDetail')?.addEventListener('click', calCloseDetail);

    document.getElementById('calNoteModal')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget && window.calModalManager && window.calModalManager.isOpen) calCloseModal();
    });
    document.getElementById('calDetailModal')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget && window.calDetailModalManager && window.calDetailModalManager.isOpen) calCloseDetail();
    });

    document.getElementById('calDeleteBtn')?.addEventListener('click', async function() {
        const id = parseInt(document.getElementById('calNoteId').value);
        if (!id) return;
        if (!confirm('حذف شود؟')) return;
        try {
            await deleteCalendarTask(id);
            calCloseModal();
            await calLoadData();
            await refreshDashboardNotes();
            toast.success('یادداشت حذف شد');
        } catch (e) { toast.error('خطا در حذف'); }
    });
}
