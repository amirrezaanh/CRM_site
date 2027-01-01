import { auth } from './auth.js';

// ============================================
// کامپوننت سایدبار
// ============================================

export function renderSidebar(container) {
    container.innerHTML = `
        <div class="sidebar-header">
            <div class="logo-icon"><i class="fas fa-chart-line"></i></div>
            <div class="logo-text">
                <span class="logo-title">CRM</span>
                <span class="logo-version">سامانه ارتباط با مشتریان</span>
            </div>
        </div>
        <div class="sidebar-date">
            <i class="fas fa-calendar-alt"></i>
            <span id="dateText">در حال بارگذاری...</span>
        </div>
        <nav class="sidebar-nav">
            <ul>
                <li class="active" data-page="dashboard"><a href="#"><i class="fas fa-chart-pie"></i><span>داشبورد</span></a></li>
                <li data-page="customers"><a href="#"><i class="fas fa-user-group"></i><span>لیدها و مشتریان</span></a></li>
                <li data-page="sales-funnel"><a href="#"><i class="fas fa-funnel-dollar"></i><span>قیف فروش</span></a></li>
                <li data-page="today-followups"><a href="#"><i class="fas fa-clock"></i><span>پیگیری‌های امروز</span></a></li>
                <li data-page="calendar"><a href="#"><i class="fas fa-calendar-days"></i><span>تقویم بصری</span></a></li>
                <li data-page="invoice-new"><a href="#"><i class="fas fa-file-invoice"></i><span>فاکتور فروش</span></a></li>
                <li data-page="invoices"><a href="#"><i class="fas fa-receipt"></i><span>فاکتورها</span></a></li>
                <li data-page="sms"><a href="#"><i class="fas fa-sms"></i><span>پیامک‌ها</span></a></li>
                
                <!-- ✅ منوی مخصوص سوپر ادمین (به طور پیش‌فرض مخفی است) -->
                <li data-page="tenants" data-role="superadmin" style="display: none;">
                    <a href="#"><i class="fas fa-server"></i><span>مدیریت مجموعه‌ها</span></a>
                </li>
                
                <li data-page="settings"><a href="#"><i class="fas fa-gear"></i><span>حساب و تنظیمات</span></a></li>
            </ul>
        </nav>
        <div class="sidebar-footer">
            <div class="user-info">
                <div class="user-avatar" id="currentUserAvatar">
                    <i class="fas fa-user"></i>
                </div>
                <div class="user-details">
                    <!-- ✅ اضافه کردن ID برای به‌روزرسانی داینامیک -->
                    <span class="user-name" id="currentUserName">کاربر مهمان</span>
                    <span class="user-role" id="currentUserRole">---</span>
                </div>
            </div>
        </div>
    `;
    updatePersianDate();
}

// ============================================
// تنظیم تاریخ شمسی
// ============================================

function updatePersianDate() {
    const dateElement = document.getElementById('dateText');
    if (!dateElement) return;

    const now = new Date();
    const persianDate = new Intl.DateTimeFormat('fa-IR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long'
    }).format(now);

    dateElement.textContent = persianDate;
}

// ============================================
// کامپوننت هدر بالا (با دکمه یادآورها)
// ============================================

export function renderHeader(container, pageTitle = 'داشبورد') {
    const isSuperAdmin = auth.user?.role === 'superadmin';

    container.innerHTML = `
        <div class="header-left">
            <h1 class="page-title" id="pageTitle">${pageTitle}</h1>
        </div>
        
        <div class="header-right">
            <div class="search-box">
                <i class="fas fa-search"></i>
                <input type="text" placeholder="جستجوی سراسری ( مشتری، فاکتور،...)" />
            </div>
            
            ${!isSuperAdmin ? `
                <button class="header-btn" id="reminderBtn" title="یادآورها" style="position: relative;">
                    <i class="fas fa-bell"></i>
                    <span>یادآورها</span>
                    <span id="reminderBadge" style="
                        position: absolute;
                        top: -6px;
                        right: -6px;
                        background: #EF4444;
                        color: #FFFFFF;
                        border-radius: 50%;
                        padding: 2px 6px;
                        font-size: 10px;
                        font-weight: 700;
                        min-width: 18px;
                        text-align: center;
                        display: none;
                    ">0</span>
                </button>

                <button class="header-btn" title="تنظیمات">
                    <i class="fas fa-cog"></i>
                    <span>تنظیمات</span>
                </button>
            ` : ''}
            
            <button class="header-btn logout-btn" title="خروج">
                <i class="fas fa-sign-out-alt"></i>
                <span>خروج</span>
            </button>
        </div>
    `;

    // رویداد دکمه یادآورها
    const reminderBtn = document.getElementById('reminderBtn');
    if (reminderBtn) {
        reminderBtn.addEventListener('click', function(e) {
            e.preventDefault();
            openReminderModal();
        });
    }

    // تنظیم رویدادهای تب‌ها پس از رندر
    setTimeout(setupReminderTabs, 100);
}

// ============================================
// به‌روزرسانی عنوان هدر
// ============================================

export function updateHeaderTitle(title) {
    const titleElement = document.getElementById('pageTitle');
    if (titleElement) {
        titleElement.textContent = title;
    }
}

// ============================================
// اعلان ها (Toast)
// ============================================

export class Toast {
    constructor() {
        this.container = document.querySelector('.toast-container');
        if (!this.container) {
            this.container = document.createElement('div');
            this.container.className = 'toast-container';
            this.container.style.cssText = `
                position: fixed;
                top: 20px;
                left: 50%;
                transform: translateX(-50%);
                z-index: 9999999;
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 8px;
                pointer-events: none;
                width: auto;
                max-width: 90%;
            `;
            document.body.appendChild(this.container);
        }
    }

    show(message, type = 'success', duration = 3500) {
        const existingToasts = this.container.querySelectorAll('.crm-toast');
        if (existingToasts.length >= 3) existingToasts[0].remove();

        const toast = document.createElement('div');
        toast.className = `crm-toast crm-toast-${type}`;
        toast.style.cssText = `
            pointer-events: auto;
            position: relative;
            transform: translateY(-20px);
            opacity: 0;
            transition: all 0.3s ease;
        `;

        const icons = {
            success: '<i class="fas fa-check-circle"></i>',
            error: '<i class="fas fa-times-circle"></i>',
            warning: '<i class="fas fa-exclamation-triangle"></i>',
            info: '<i class="fas fa-info-circle"></i>'
        };

        toast.innerHTML = `
            <div class="crm-toast-icon">${icons[type] || icons.info}</div>
            <div class="crm-toast-message">${message}</div>
            <button class="crm-toast-close"><i class="fas fa-times"></i></button>
        `;

        this.container.appendChild(toast);

        requestAnimationFrame(() => {
            toast.style.transform = 'translateY(0)';
            toast.style.opacity = '1';
        });

        toast.querySelector('.crm-toast-close').addEventListener('click', () => {
            this.hide(toast);
        });

        setTimeout(() => this.hide(toast), duration);
    }

    hide(toast) {
        toast.style.transform = 'translateY(-20px)';
        toast.style.opacity = '0';
        setTimeout(() => {
            if (toast.parentNode) toast.remove();
        }, 300);
    }

    success(message) { this.show(message, 'success'); }
    error(message) { this.show(message, 'error'); }
    warning(message) { this.show(message, 'warning'); }
    info(message) { this.show(message, 'info'); }
}

export const toast = new Toast();
window.toast = toast;

// ============================================
// مودال ها
// ============================================

export class Modal {
    constructor(modalId) {
        this.modal = document.getElementById(modalId);
        if (!this.modal) {
            console.warn(`⚠️ مودال با آیدی ${modalId} یافت نشد`);
            return;
        }

        this.isOpen = false;
        this.isAnimating = false;
        this.closeTimeout = null;
        this.abortController = new AbortController();

        this.modal.classList.remove('active', 'closing');
        this.modal.style.display = 'none';
        this.modal.style.opacity = '0';
        this.modal.style.visibility = 'hidden';
        document.body.style.overflow = '';

        this.setupEvents();
    }

    setupEvents() {
        this.modal.addEventListener('click', (e) => {
            if (e.target === this.modal && this.isOpen && !this.isAnimating) {
                this.close();
            }
        }, { signal: this.abortController.signal });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isOpen && !this.isAnimating) {
                this.close();
            }
        }, { signal: this.abortController.signal });
    }

    open() {
        if (this.isAnimating) return;
        if (this.isOpen) {
            this.close(() => this.open());
            return;
        }

        this.isAnimating = true;
        this.modal.style.display = 'flex';
        this.modal.style.visibility = 'visible';

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                this.modal.classList.remove('closing');
                this.modal.classList.add('active');
                this.modal.style.opacity = '1';
                document.body.style.overflow = 'hidden';
                this.isOpen = true;
                this.isAnimating = false;
            });
        });
    }

    close(callback) {
        if (this.isAnimating) return;
        if (!this.isOpen) {
            if (callback) callback();
            return;
        }

        this.isAnimating = true;
        this.modal.classList.remove('active');
        this.modal.classList.add('closing');
        this.modal.style.opacity = '0';
        document.body.style.overflow = '';

        if (this.closeTimeout) clearTimeout(this.closeTimeout);
        this.closeTimeout = setTimeout(() => {
            this.modal.style.display = 'none';
            this.modal.style.visibility = 'hidden';
            this.modal.classList.remove('closing');
            this.isOpen = false;
            this.isAnimating = false;
            this.closeTimeout = null;
            if (callback) callback();
        }, 300);
    }

    destroy() {
        if (this.closeTimeout) clearTimeout(this.closeTimeout);
        this.abortController.abort();
        this.modal.classList.remove('active', 'closing');
        this.modal.style.display = 'none';
        this.modal.style.opacity = '0';
        this.modal.style.visibility = 'hidden';
        document.body.style.overflow = '';
        this.isOpen = false;
        this.isAnimating = false;
    }
}

window.Modal = Modal;

// ============================================
// رندر جداول
// ============================================

export class Table {
    constructor(config = {}) {
        this.container = config.container || document.getElementById('customersTableBody');
        this.columns = config.columns || [];
        this.data = config.data || [];
        this.itemsPerPage = config.itemsPerPage || 50;
        this.currentPage = 1;
        this.totalItems = config.totalItems !== undefined ? config.totalItems : this.data.length;
        this.serverSidePagination = config.serverSidePagination || false;
        this.onAction = config.onAction || null;
        this.emptyMessage = config.emptyMessage || 'هیچ داده‌ای وجود ندارد';
        this.onPageChange = config.onPageChange || null;
        this.render();
    }

    render() {
        if (!this.container) return;
        
        const totalPages = Math.ceil(this.totalItems / this.itemsPerPage) || 1;
        if (this.currentPage > totalPages) this.currentPage = totalPages;
        if (this.currentPage < 1) this.currentPage = 1;
        
        const start = (this.currentPage - 1) * this.itemsPerPage;
        const end = Math.min(start + this.itemsPerPage, this.totalItems);
        
        const pageData = this.serverSidePagination ? this.data : this.data.slice(start, end);
        
        let html = '';
        if (pageData.length === 0 && this.totalItems === 0) {
            html = `
                <tr>
                    <td colspan="${this.columns.length + (this.onAction ? 1 : 0)}" 
                        style="text-align:center;padding:30px;color:#6C7293;">
                        <i class="fas fa-inbox" style="font-size:32px;display:block;margin-bottom:10px;color:#1E2130;"></i>
                        ${this.emptyMessage}
                    </td>
                </tr>
            `;
        } else {
            html = pageData.map(row => {
                let rowHtml = `<tr data-id="${row.id}">`;
                this.columns.forEach(col => {
                    const value = this.formatValue(row[col.key], col.format);
                    rowHtml += `<td>${value}</td>`;
                });
                if (this.onAction) {
                    rowHtml += `
                        <td>
                            <div class="action-buttons">
                                ${this.renderActions(row)}
                            </div>
                        </td>
                    `;
                }
                rowHtml += `</tr>`;
                return rowHtml;
            }).join('');
        }
        this.container.innerHTML = html;
        this.updatePagination(totalPages, start, end);
        this.bindEvents();
        
        const countEl = document.querySelector('.table-count');
        if (countEl) {
            countEl.textContent = this.toPersianDigits(this.totalItems);
        }
    }

    renderActions(row) {
        const actions = [
            { action: 'details', icon: 'fa-eye', title: 'جزئیات', class: 'details' },
            { action: 'edit', icon: 'fa-edit', title: 'ویرایش', class: 'edit' },
            { action: 'delete', icon: 'fa-trash', title: 'حذف', class: 'delete' }
        ];
        return actions.map(a => `
            <button class="action-btn ${a.class}" 
                    data-action="${a.action}" 
                    data-id="${row.id}"
                    title="${a.title}">
                <i class="fas ${a.icon}"></i>
            </button>
        `).join('');
    }

    updatePagination(totalPages, start, end) {
        const infoEl = document.getElementById('paginationInfo');
        const buttonsEl = document.getElementById('paginationButtons');
        if (infoEl) {
            if (this.totalItems === 0) {
                infoEl.textContent = 'هیچ داده‌ای وجود ندارد';
            } else {
                infoEl.textContent = `نمایش ${this.toPersianDigits(start + 1)} تا ${this.toPersianDigits(end)} از ${this.toPersianDigits(this.totalItems)}`;
            }
        }
        if (!buttonsEl) return;
        if (totalPages <= 1) {
            buttonsEl.innerHTML = '';
            return;
        }
        let html = '';
        html += `<button class="page-btn" data-page="prev" ${this.currentPage <= 1 ? 'disabled' : ''}>
            <i class="fas fa-chevron-right"></i>
        </button>`;
        const maxVisible = 5;
        let startPage = Math.max(1, this.currentPage - Math.floor(maxVisible / 2));
        let endPage = Math.min(totalPages, startPage + maxVisible - 1);
        if (endPage - startPage < maxVisible - 1) {
            startPage = Math.max(1, endPage - maxVisible + 1);
        }
        if (startPage > 1) {
            html += `<button class="page-btn" data-page="1">۱</button>`;
            if (startPage > 2) html += `<button class="page-btn" disabled>...</button>`;
        }
        for (let i = startPage; i <= endPage; i++) {
            html += `<button class="page-btn ${i === this.currentPage ? 'active' : ''}" 
                           data-page="${i}">${this.toPersianDigits(i)}</button>`;
        }
        if (endPage < totalPages) {
            if (endPage < totalPages - 1) html += `<button class="page-btn" disabled>...</button>`;
            html += `<button class="page-btn" data-page="${totalPages}">${this.toPersianDigits(totalPages)}</button>`;
        }
        html += `<button class="page-btn" data-page="next" ${this.currentPage >= totalPages ? 'disabled' : ''}>
            <i class="fas fa-chevron-left"></i>
        </button>`;
        buttonsEl.innerHTML = html;

        // رویدادهای دکمه‌های صفحه‌بندی
        buttonsEl.querySelectorAll('.page-btn:not([disabled])').forEach(btn => {
            btn.addEventListener('click', () => {
                const page = btn.dataset.page;
                if (page === 'prev') this.goToPage(this.currentPage - 1);
                else if (page === 'next') this.goToPage(this.currentPage + 1);
                else this.goToPage(parseInt(page));
            });
        });
    }

    formatValue(value, format) {
        if (value === null || value === undefined) return '-';
        if (format === 'phone') return this.toPersianDigits(value);
        if (format === 'date') return value;
        if (format === 'status') {
            const statusMap = {
                'جدید': 'new',
                'تماس اولیه': 'first-contact',
                'نیازسنجی شده': 'need-analysis',
                'پیگیری': 'follow-up',
                'پیش فاکتور ارسال شده': 'proforma-sent',
                'در انتظار پرداخت': 'waiting-payment',
                'فروش موفق': 'won',
                'باخت': 'lost'
            };
            const cls = statusMap[value] || 'new';
            return `<span class="status-badge ${cls}">${value}</span>`;
        }
        if (format === 'representative') {
            return `<span class="representative-badge">${value}</span>`;
        }
        return value;
    }

    toPersianDigits(num) {
        if (num === undefined || num === null) return '';
        return num.toString().replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);
    }

    bindEvents() {
        // رویدادهای دکمه‌های عملیات
        this.container.querySelectorAll('.action-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const action = btn.dataset.action;
                const id = parseInt(btn.dataset.id);
                if (this.onAction) {
                    this.onAction(action, id);
                }
            });
        });
    }

    goToPage(page) {
        const totalPages = Math.ceil(this.totalItems / this.itemsPerPage) || 1;
        if (page < 1 || page > totalPages) return;
        this.currentPage = page;
        
        if (this.serverSidePagination && this.onPageChange) {
            this.onPageChange(page);
        } else {
            this.render();
        }
    }

    setData(data, totalItems = null) {
        this.data = data || [];
        if (totalItems !== null) {
            this.totalItems = totalItems;
        } else {
            this.totalItems = this.data.length;
        }
        this.currentPage = 1;
        this.render();
    }
}

// ============================================
// ============================================
// *********** DATEPICKER **********************
// ============================================
// ============================================

class PersianDatepicker {
    constructor(inputElement, options = {}) {
        this.input = inputElement;
        this.input.__datepickerInstance = this;
        this.options = {
            onSelect: options.onSelect || null,
            ...options
        };

        this.container = null;
        this.view = 'day';
        this.input.placeholder = '۱۴۰۵/۰۴/۱۴';

        const now = this.getCurrentDate();
        this.selectedYear = now.year;
        this.selectedMonth = now.month;
        this.selectedDay = now.day;

        this.abortController = new AbortController();
        this.createIcon();
        this.bindEvents();
        this.input.dataset.datepickerInitialized = 'true';
    }

    static toEnglishDigits(str) {
        if (!str) return str;
        const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
        const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
        return str.toString().replace(/[۰-۹]/g, d => persianDigits.indexOf(d))
                            .replace(/[٠-٩]/g, d => arabicDigits.indexOf(d));
    }

    getCurrentDate() {
        const now = new Date();
        const gy = now.getFullYear();
        const gm = now.getMonth() + 1;
        const gd = now.getDate();
        const [jy, jm, jd] = this.gregorianToJalali(gy, gm, gd);
        return { year: jy, month: jm, day: jd };
    }

    gregorianToJalali(gy, gm, gd) {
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

    static jalaliToGregorian(jy, jm, jd) {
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

    static getPersianMonths() {
        return ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
                'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
    }

    static getPersianWeekDays() {
        return ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
    }

    static getDaysInMonth(year, month) {
        if (month <= 6) return 31;
        if (month <= 11) return 30;
        const leapYears = [1, 5, 9, 13, 17, 22, 26, 30];
        const base = (year - 1342) % 33;
        return leapYears.includes(base) ? 30 : 29;
    }

    static toPersianNumber(num) {
        if (num === undefined || num === null || isNaN(num)) return '';
        return num.toString().replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);
    }

    getFirstDayOfWeek(jy, jm) {
        const [gy, gm, gd] = PersianDatepicker.jalaliToGregorian(jy, jm, 1);
        const date = new Date(gy, gm - 1, gd);
        const day = date.getDay();
        return (day + 1) % 7;
    }

    createIcon() {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'position:relative;display:inline-block;width:100%;';
        this.input.parentNode.insertBefore(wrapper, this.input);
        wrapper.appendChild(this.input);

        const icon = document.createElement('span');
        icon.style.cssText = `
            position: absolute;
            left: 12px;
            top: 50%;
            transform: translateY(-50%);
            cursor: pointer;
            color: #6C7293;
            opacity: 0.7;
            transition: all 0.2s ease;
            z-index: 1;
            display: flex;
            align-items: center;
            justify-content: center;
            pointer-events: auto;
        `;

        icon.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"
                viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
            </svg>
        `;
        icon.title = 'انتخاب تاریخ';
        this.input.style.paddingLeft = '38px';
        wrapper.appendChild(icon);

        this.icon = icon;
        this.wrapper = wrapper;

        icon.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            if (this.container) {
                this.hide();
            } else {
                this.show();
            }
        });
    }

    bindEvents() {
        this.input.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            
            if (this.container) {
                this.hide();
            } else {
                this.show();
            }
        }, { signal: this.abortController.signal });

        if (!window.__datepickerGlobalListenersAdded) {
            const globalClickHandler = (e) => {
                document.querySelectorAll('.persian-date-input').forEach(input => {
                    const instance = input.__datepickerInstance;
                    if (instance && instance.container) {
                        const isInside = instance.container.contains(e.target);
                        const isInput = e.target === input;
                        const isIcon = e.target === instance.icon || (instance.icon && instance.icon.contains(e.target));
                        const isWrapper = instance.wrapper && instance.wrapper.contains(e.target);
                        
                        if (!isInside && !isInput && !isIcon && !isWrapper) {
                            instance.hide();
                        }
                    }
                });
            };
            
            const globalKeyHandler = (e) => {
                if (e.key === 'Escape') {
                    document.querySelectorAll('.persian-date-input').forEach(input => {
                        const instance = input.__datepickerInstance;
                        if (instance && instance.container) {
                            instance.hide();
                        }
                    });
                }
            };
            
            document.addEventListener('click', globalClickHandler, { signal: this.abortController.signal });
            document.addEventListener('keydown', globalKeyHandler, { signal: this.abortController.signal });
            
            window.__datepickerGlobalListenersAdded = true;
        }
    }

    show() {
        if (this.container) {
            this.hide();
        }

        this.container = document.createElement('div');
        this.container.style.cssText = `
            position: fixed;
            background: #1A1D2E;
            border: 1px solid #2D3150;
            border-radius: 12px;
            box-shadow: 0 8px 32px rgba(0,0,0,0.6);
            z-index: 999999;
            width: 280px;
            font-family: 'Vazirmatn', sans-serif;
            direction: rtl;
            padding: 12px;
            user-select: none;
        `;

        const rect = this.input.getBoundingClientRect();
        let top = rect.bottom + 8;
        let left = rect.left;

        if (top + 340 > window.innerHeight) {
            top = rect.top - 340 - 8;
        }
        if (left + 280 > window.innerWidth) {
            left = window.innerWidth - 280 - 10;
        }
        if (left < 10) left = 10;

        this.container.style.top = top + 'px';
        this.container.style.left = left + 'px';

        this.view = 'day';
        this.render();
        document.body.appendChild(this.container);
    }

    hide() {
        if (this.container) {
            if (this.container.parentNode) {
                this.container.remove();
            }
            this.container = null;
        }
    }

    render() {
        if (!this.container) return;
        if (this.view === 'day') {
            this.renderDayView();
        } else if (this.view === 'month') {
            this.renderMonthView();
        } else if (this.view === 'year') {
            this.renderYearView();
        }
    }

    renderDayView() {
        const months = PersianDatepicker.getPersianMonths();
        const weekDays = PersianDatepicker.getPersianWeekDays();

        if (!this.selectedYear || !this.selectedMonth || isNaN(this.selectedYear)) {
            const now = this.getCurrentDate();
            this.selectedYear = now.year;
            this.selectedMonth = now.month;
            this.selectedDay = now.day;
        }

        const daysInMonth = PersianDatepicker.getDaysInMonth(this.selectedYear, this.selectedMonth);
        const today = this.getCurrentDate();
        const firstDayOfWeek = this.getFirstDayOfWeek(this.selectedYear, this.selectedMonth);

        const currentYear = this.getCurrentDate().year;
        const yearStart = currentYear - 5;
        const yearEnd = currentYear + 5;

        let html = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid rgba(139,146,155,0.15);gap:8px;">
                <select class="dp-month-select" style="flex:1;background:rgba(255,255,255,0.05);border:1px solid rgba(139,146,155,0.2);color:#FFFFFF;border-radius:6px;padding:6px 8px;font-size:13px;font-family:'Vazirmatn',sans-serif;cursor:pointer;outline:none;">
                    ${months.map((m, i) =>
                        `<option value="${i+1}" ${i+1 === this.selectedMonth ? 'selected' : ''}
                         style="background:#1A1D2E;color:#FFFFFF;">${m}</option>`
                    ).join('')}
                </select>
                <select class="dp-year-select" style="flex:1;background:rgba(255,255,255,0.05);border:1px solid rgba(139,146,155,0.2);color:#FFFFFF;border-radius:6px;padding:6px 8px;font-size:13px;font-family:'Vazirmatn',sans-serif;cursor:pointer;outline:none;">
                    ${Array.from({length: yearEnd - yearStart + 1}, (_, i) => {
                        const y = yearStart + i;
                        return `<option value="${y}" ${y === this.selectedYear ? 'selected' : ''}
                                style="background:#1A1D2E;color:#FFFFFF;">${PersianDatepicker.toPersianNumber(y)}</option>`;
                    }).join('')}
                </select>
            </div>

            <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:8px;text-align:center;">
                ${weekDays.map(d => `<span style="color:#6366F1;font-size:12px;font-weight:600;">${d}</span>`).join('')}
            </div>

            <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:12px;">
        `;

        for (let i = 0; i < firstDayOfWeek; i++) {
            html += `<div style="padding:6px 0;"></div>`;
        }

        for (let d = 1; d <= daysInMonth; d++) {
            const isSelected = (d === this.selectedDay);
            const isToday = (d === today.day &&
                            this.selectedMonth === today.month &&
                            this.selectedYear === today.year);

            let bg = '';
            let style = 'text-align:center;padding:6px 0;cursor:pointer;font-size:13px;';
            
            if (isSelected) {
                bg = 'background:#6366F1;color:#FFFFFF;border-radius:6px;font-weight:600;';
            } else if (isToday) {
                bg = 'background:rgba(99,102,241,0.2);color:#818CF8;border-radius:6px;font-weight:600;';
            } else {
                bg = 'color:#A0A5D0;';
            }

            const persianDay = PersianDatepicker.toPersianNumber(d);
            html += `
                <div class="dp-day" data-day="${d}"
                     style="${style}${bg}">
                    ${persianDay}
                </div>
            `;
        }

        html += `
            </div>

            <div style="display:flex;justify-content:center;padding-top:8px;border-top:1px solid rgba(139,146,155,0.15);">
                <button class="dp-today" style="background:rgba(99,102,241,0.15);color:#6366F1;border:none;border-radius:8px;padding:6px 24px;font-size:13px;font-weight:600;cursor:pointer;font-family:'Vazirmatn',sans-serif;">
                    امروز
                </button>
            </div>
        `;

        this.container.innerHTML = html;
        this.attachDayEvents();
    }

    renderMonthView() {
        const months = PersianDatepicker.getPersianMonths();

        let html = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid rgba(139,146,155,0.15);">
                <span style="color:#FFFFFF;font-size:16px;font-weight:600;cursor:pointer;" class="dp-year">${PersianDatepicker.toPersianNumber(this.selectedYear)}</span>
                <button class="dp-back" style="background:rgba(255,255,255,0.05);border:none;color:#A0A5D0;cursor:pointer;border-radius:4px;padding:2px 12px;">‹ بازگشت</button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
        `;

        months.forEach((month, index) => {
            const num = index + 1;
            const isSelected = (num === this.selectedMonth);
            const bg = isSelected ? 'background:#6366F1;color:#FFFFFF;border-radius:8px;' : '';

            html += `
                <div class="dp-month-item" data-month="${num}"
                     style="text-align:center;padding:10px 4px;background:rgba(255,255,255,0.04);border-radius:8px;cursor:pointer;color:#A0A5D0;font-size:13px;${bg}">
                    ${month}
                </div>
            `;
        });

        html += `</div>`;
        this.container.innerHTML = html;
        this.attachMonthEvents();
    }

    renderYearView() {
        const currentYear = this.selectedYear || this.getCurrentDate().year;
        const startYear = Math.floor(currentYear / 10) * 10;
        const endYear = startYear + 9;

        let html = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid rgba(139,146,155,0.15);">
                <button class="dp-nav-year" data-dir="-1" style="background:rgba(255,255,255,0.05);border:none;color:#A0A5D0;cursor:pointer;border-radius:4px;padding:2px 12px;">‹‹</button>
                <span style="color:#FFFFFF;font-size:16px;font-weight:600;">${PersianDatepicker.toPersianNumber(startYear)} - ${PersianDatepicker.toPersianNumber(endYear)}</span>
                <button class="dp-nav-year" data-dir="1" style="background:rgba(255,255,255,0.05);border:none;color:#A0A5D0;cursor:pointer;border-radius:4px;padding:2px 12px;">››</button>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
        `;

        for (let y = startYear; y <= endYear; y++) {
            const isSelected = (y === this.selectedYear);
            const bg = isSelected ? 'background:#6366F1;color:#FFFFFF;border-radius:8px;' : '';

            html += `
                <div class="dp-year-item" data-year="${y}"
                     style="text-align:center;padding:10px 4px;background:rgba(255,255,255,0.04);border-radius:8px;cursor:pointer;color:#A0A5D0;font-size:13px;${bg}">
                    ${PersianDatepicker.toPersianNumber(y)}
                </div>
            `;
        }

        html += `</div>`;
        this.container.innerHTML = html;
        this.attachYearEvents();
    }

    attachDayEvents() {
        const self = this;

        const monthSelect = this.container.querySelector('.dp-month-select');
        if (monthSelect) {
            monthSelect.addEventListener('change', function() {
                self.selectedMonth = parseInt(this.value, 10);
                const maxDay = PersianDatepicker.getDaysInMonth(self.selectedYear, self.selectedMonth);
                if (self.selectedDay > maxDay) self.selectedDay = maxDay;
                self.render();
            });
        }

        const yearSelect = this.container.querySelector('.dp-year-select');
        if (yearSelect) {
            yearSelect.addEventListener('change', function() {
                self.selectedYear = parseInt(this.value, 10);
                const maxDay = PersianDatepicker.getDaysInMonth(self.selectedYear, self.selectedMonth);
                if (self.selectedDay > maxDay) self.selectedDay = maxDay;
                self.render();
            });
        }

        this.container.querySelectorAll('.dp-day').forEach(el => {
            el.addEventListener('click', function() {
                const day = parseInt(this.dataset.day, 10);
                if (!isNaN(day)) {
                    self.selectedDay = day;
                    self.selectDate();
                }
            });
        });

        const todayBtn = this.container.querySelector('.dp-today');
        if (todayBtn) {
            todayBtn.addEventListener('click', function() {
                const now = self.getCurrentDate();
                self.selectedYear = now.year;
                self.selectedMonth = now.month;
                self.selectedDay = now.day;
                self.selectDate();
            });
        }
    }

    attachMonthEvents() {
        const self = this;

        this.container.querySelectorAll('.dp-month-item').forEach(el => {
            el.addEventListener('click', function() {
                const month = parseInt(this.dataset.month, 10);
                if (!isNaN(month)) {
                    self.selectedMonth = month;
                    self.view = 'day';
                    self.render();
                }
            });
        });

        const backBtn = this.container.querySelector('.dp-back');
        if (backBtn) {
            backBtn.addEventListener('click', () => {
                self.view = 'day';
                self.render();
            });
        }

        const yearEl = this.container.querySelector('.dp-year');
        if (yearEl) {
            yearEl.addEventListener('click', () => {
                self.view = 'year';
                self.render();
            });
        }
    }

    attachYearEvents() {
        const self = this;

        this.container.querySelectorAll('.dp-year-item').forEach(el => {
            el.addEventListener('click', function() {
                const year = parseInt(this.dataset.year, 10);
                if (!isNaN(year)) {
                    self.selectedYear = year;
                    self.view = 'month';
                    self.render();
                }
            });
        });

        this.container.querySelectorAll('.dp-nav-year').forEach(el => {
            el.addEventListener('click', function() {
                const dir = parseInt(this.dataset.dir, 10);
                if (!isNaN(dir)) {
                    self.selectedYear += dir * 10;
                    self.render();
                }
            });
        });
    }

    selectDate() {
        if (this.selectedYear && this.selectedMonth && this.selectedDay) {
            const year = this.selectedYear;
            const month = String(this.selectedMonth).padStart(2, '0');
            const day = String(this.selectedDay).padStart(2, '0');
            const formatted = `${year}/${month}/${day}`;

            this.input.value = formatted;

            const event = new Event('change', { bubbles: true });
            this.input.dispatchEvent(event);

            if (this.options.onSelect) {
                this.options.onSelect(formatted);
            }
        }
        this.hide();
    }

    setValue(date) {
        this.input.value = date;
        const parts = date.split('/').map(p => parseInt(PersianDatepicker.toEnglishDigits(p), 10));
        if (parts.length === 3 && !parts.some(isNaN)) {
            this.selectedYear = parts[0];
            this.selectedMonth = parts[1];
            this.selectedDay = parts[2];
        }
    }

    getValue() {
        return this.input.value;
    }

    clear() {
        this.input.value = '';
        const now = this.getCurrentDate();
        this.selectedYear = now.year;
        this.selectedMonth = now.month;
        this.selectedDay = now.day;
    }

    destroy() {
        this.hide();
        if (this.abortController) {
            this.abortController.abort();
            this.abortController = new AbortController();
        }
        if (this.wrapper && this.wrapper.parentNode) {
            this.wrapper.parentNode.replaceChild(this.input, this.wrapper);
        }
        this.input.style.paddingLeft = '';
        delete this.input.dataset.datepickerInitialized;
        delete this.input.__datepickerInstance;
    }
}

// ============================================
// توابع Datepicker
// ============================================

export function initPersianDatepicker(selector, options = {}) {
    const elements = document.querySelectorAll(selector);
    const instances = [];
    
    elements.forEach(el => {
        if (el.__datepickerInstance) {
            el.__datepickerInstance.destroy();
            delete el.__datepickerInstance;
        }
        delete el.dataset.datepickerInitialized;
        const instance = new PersianDatepicker(el, options);
        el.__datepickerInstance = instance;
        instances.push(instance);
    });
    
    return instances;
}

export function injectDatepickerStyles() {
    const styleId = 'persian-datepicker-styles';
    if (document.getElementById(styleId)) return;

    const styles = `
        .datepicker-wrapper {
            position: relative;
            display: inline-block;
            width: 100%;
        }
        .persian-date-input {
            padding-left: 38px !important;
            cursor: pointer;
        }
        .persian-date-input:focus {
            border-color: #6366F1;
        }
        .dp-day:hover:not([style*="background:#6366F1"]) {
            background: rgba(99, 102, 241, 0.2) !important;
            border-radius: 6px;
        }
        .dp-month-item:hover,
        .dp-year-item:hover {
            background: rgba(99, 102, 241, 0.2) !important;
            border-radius: 8px;
        }
        .dp-month-select,
        .dp-year-select {
            background-image: url("data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23A0A5D0' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
            background-repeat: no-repeat;
            background-position: left 8px center;
            padding-left: 26px !important;
            appearance: none;
            -webkit-appearance: none;
        }
        .dp-month-select:hover,
        .dp-year-select:hover {
            border-color: #6366F1;
        }
        .dp-month-select:focus,
        .dp-year-select:focus {
            border-color: #6366F1;
            outline: none;
        }
        .dp-month-select option,
        .dp-year-select option {
            background: #1A1D2E;
            color: #FFFFFF;
            padding: 6px;
        }
    `;

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = styles;
    document.head.appendChild(style);
}

export function setupAllDatepickers(container = document) {
    injectDatepickerStyles();

    const inputs = container.querySelectorAll('.persian-date-input');
    const instances = [];

    inputs.forEach(el => {
        if (el.__datepickerInstance) {
            el.__datepickerInstance.destroy();
            delete el.__datepickerInstance;
        }
        delete el.dataset.datepickerInitialized;
        
        const instance = new PersianDatepicker(el, {
            onSelect: (value) => {
                const event = new CustomEvent('dateSelected', {
                    detail: { value, element: el }
                });
                el.dispatchEvent(event);
            }
        });
        instances.push(instance);
    });

    return instances;
}

// ============================================
// ============================================
// *********** مودال یادآورها ******************
// ============================================
// ============================================

let reminderModalManager = null;
let reminderData = {
    tasks: [],
    invoices: []
};

// ============================================
// باز کردن مودال یادآورها
// ============================================

export async function openReminderModal() {
    const modal = document.getElementById('reminderModal');
    if (!modal) {
        toast.error('مودال یادآورها یافت نشد!');
        return;
    }

    if (!reminderModalManager || reminderModalManager.modal !== modal) {
        if (reminderModalManager) {
            try { reminderModalManager.destroy(); } catch(e) {}
        }
        reminderModalManager = new Modal('reminderModal');
    }

    const closeBtns = ['closeReminderModal', 'closeReminderFooter'];
    closeBtns.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            const newEl = el.cloneNode(true);
            el.parentNode.replaceChild(newEl, el);
            newEl.addEventListener('click', () => {
                if (reminderModalManager) reminderModalManager.close();
            });
        }
    });

    modal.addEventListener('click', (e) => {
        if (e.target === modal && reminderModalManager && reminderModalManager.isOpen) {
            reminderModalManager.close();
        }
    });

    // بارگذاری داده‌ها
    await loadReminderData();

    // نمایش تب پیش‌فرض (همه)
    showReminderTab('all');

    reminderModalManager.open();
}

// ============================================
// بارگذاری داده‌های یادآورها
// ============================================

export async function loadReminderData() {
    try {
        // دریافت تسک‌های امروز
        const todayTasksResponse = await fetch('/api/tasks/today');
        let tasks = [];
        if (todayTasksResponse.ok) {
            const data = await todayTasksResponse.json();
            tasks = data.tasks || [];
        }

        // دریافت فاکتورها
        const invoicesResponse = await fetch('/api/invoices?page=1&limit=999');
        let invoices = [];
        if (invoicesResponse.ok) {
            const data = await invoicesResponse.json();
            invoices = data.data || [];
        }

        // فیلتر فاکتورهای نزدیک به سررسید (2 روز مانده یا گذشته)
        const todayJalali = getTodayJalaliNum();
        const filteredInvoices = invoices.filter(inv => {
            if (!inv.due_date) return false;
            if (inv.is_returned || inv.is_cancelled) return false;
            const paidAmount = inv.paid_amount || 0;
            if (paidAmount >= (inv.total_price || 0)) return false;
            
            const dueNum = dateStrToNum(inv.due_date);
            const diff = dueNum - todayJalali;
            return diff <= 2;
        });

        reminderData.tasks = tasks;
        reminderData.invoices = filteredInvoices;

        updateReminderBadges();

    } catch (error) {
        console.error('❌ خطا در بارگذاری یادآورها:', error);
        toast.error('خطا در بارگذاری یادآورها');
    }
}

export async function loadUsersTable() {
    const tbody = document.getElementById('usersTableBody');
    if (!tbody) return;

    try {
        const response = await fetch('/api/auth/users', {
            headers: auth.getHeaders()
        });

        if (!response.ok) throw new Error('خطا در دریافت کاربران');

        const users = await response.json();

        if (users.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align:center;padding:30px;color:#6C7293;">
                        <i class="fas fa-users" style="font-size:32px;display:block;margin-bottom:10px;color:#1E2130;"></i>
                        هیچ کاربری ثبت نشده است
                    </td>
                </tr>
            `;
            return;
        }

        const roleMap = {
            'admin': 'مدیر کل',
            'manager': 'مدیر',
            'marketer': 'بازاریاب'
        };

        const canManage = auth.isAdmin || auth.hasPermission('user.manage');
        const canSetPerms = auth.isAdmin || auth.hasPermission('user.permissions');

        const rows = users.map(user => {
            const isActive = user.is_active;
            const roleName = roleMap[user.role] || user.role;
            const fullName = user.full_name || '-';
            const lastLogin = user.last_login || '-';
            const parentLabel = user.role === 'admin'
                ? '—'
                : (user.parent_name ? escapeHtml(user.parent_name) : '<span style="color:#EF4444;">تعیین نشده</span>');

            return `
                <tr data-user-id="${user.id}">
                    <td style="color:#FFFFFF;font-weight:500;">${fullName}</td>
                    <td>${user.username}</td>
                    <td><span class="representative-badge">${roleName}</span></td>
                    <td>
                        <span class="status-badge ${isActive ? 'won' : 'lost'}">
                            ${isActive ? 'فعال' : 'غیرفعال'}
                        </span>
                    </td>
                    <td>${parentLabel}</td>
                    <td style="font-size:12px;color:#6C7293;">${lastLogin}</td>
                    <td>
                        <div class="action-buttons">
                            ${canSetPerms && user.role !== 'admin' && auth.user?.id !== user.id ? `
                            <button class="action-btn" data-action="permissions" title="تنظیم دسترسی‌ها" style="color:#10b981;">
                                <i class="fas fa-user-shield"></i>
                            </button>` : ''}
                            ${canManage ? `
                            <button class="action-btn edit" data-action="edit" title="ویرایش" ${auth.user?.id === user.id ? 'style="display:none;"' : ''}>
                                <i class="fas fa-edit"></i>
                            </button>
                            <button class="action-btn" data-action="toggle" title="${isActive ? 'غیرفعال' : 'فعال'}" style="color:${isActive ? '#FF9800' : '#4CAF50'};">
                                <i class="fas ${isActive ? 'fa-pause' : 'fa-play'}"></i>
                            </button>
                            <!-- ✅ اصلاح شد: user به جای u -->
                            <button class="action-btn delete" onclick="window.openDeleteConfirmModal(${user.id}, '${user.full_name || user.username}')" title="حذف" style="color: #EF4444;">
                                <i class="fas fa-trash"></i>
                            </button>` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        tbody.innerHTML = rows;
        document.getElementById('usersCount').textContent = toPersianDigits(users.length);

        // رویدادهای دکمه‌ها
        tbody.querySelectorAll('.action-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                const row = this.closest('tr');
                const id = parseInt(row.dataset.userId);
                const action = this.dataset.action;

                if (action === 'permissions') {
                    window.openPermissionsModal(id);
                } else if (action === 'edit') {
                    window.openEditUserModal(id);
                } else if (action === 'toggle') {
                    window.toggleUserActive(id);
                }
                // حذف دیگر اینجا هندل نمی‌شود چون مستقیماً onclick دارد
            });
        });

    } catch (error) {
        console.error('❌ خطا:', error);
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center;padding:30px;color:#EF4444;">
                    <i class="fas fa-exclamation-circle" style="font-size:24px;display:block;margin-bottom:10px;"></i>
                    خطا در بارگذاری کاربران
                </td>
            </tr>
        `;
    }
}

// ============================================
// توابع مدیریت کاربران
// ============================================

export function setupUserModal() {
    const modal = document.getElementById('userModal');
    const form = document.getElementById('userForm');
    if (!modal || !form) return;

    if (window.__userModalManager) window.__userModalManager.destroy();
    const modalManager = new Modal('userModal');
    window.__userModalManager = modalManager;
    setTimeout(() => initPersianDatepicker('#userTargetDate'), 100);

    // دکمه‌های بستن
    ['closeUserModal', 'cancelUserModal'].forEach(id => {
        const el = modal.querySelector(`#${id}`);
        if (el) {
            const newEl = el.cloneNode(true);
            el.parentNode.replaceChild(newEl, el);
            newEl.addEventListener('click', () => modalManager.close());
        }
    });

    form.addEventListener('submit', async function(e) {
        e.preventDefault();

        const editId = document.getElementById('editUserId').value;
        const isEdit = editId !== '';

        const fullName = document.getElementById('userFullName').value.trim();
        const username = document.getElementById('userUsername').value.trim();
        const password = document.getElementById('userPassword').value;
        const role = document.getElementById('userRole').value;

        if (!fullName || !username) {
            toast.warning('نام و نام کاربری الزامی است');
            return;
        }

        if (!isEdit && !password) {
            toast.warning('رمز عبور الزامی است');
            return;
        }

        if (password && password.length < 6) {
            toast.warning('رمز عبور باید حداقل ۶ کاراکتر باشد');
            return;
        }

        try {
            const data = { full_name: fullName, username, role };
            if (password) data.password = password;
            data.parent_id = parseInt(document.getElementById('userParent').value) || null;
            const toEn = s => String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
            data.sales_target = parseInt(toEn(document.getElementById('userSalesTarget').value).replace(/[^\d]/g, '')) || 0;
            data.target_date = toEn(document.getElementById('userTargetDate').value.trim()).replace(/-/g, '/') || null;

            const url = isEdit ? `/api/auth/users/${editId}` : '/api/auth/users';
            const method = isEdit ? 'PUT' : 'POST';

            const response = await fetch(url, {
                method,
                headers: auth.getHeaders(),
                body: JSON.stringify(data)
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.detail || 'خطا در ذخیره کاربر');
            }

            toast.success(isEdit ? 'کاربر با موفقیت ویرایش شد' : 'کاربر با موفقیت ایجاد شد');
            modalManager.close();
            await loadUsersTable();

        } catch (error) {
            toast.error('خطا: ' + error.message);
        }
    });

    // دکمه افزودن کاربر
    document.getElementById('openAddUserModal')?.addEventListener('click', () => {
        document.getElementById('userModalTitle').textContent = 'افزودن کاربر جدید';
        document.getElementById('userSubmitText').textContent = 'ایجاد کاربر';
        document.getElementById('editUserId').value = '';
        document.getElementById('userFullName').value = '';
        document.getElementById('userUsername').value = '';
        document.getElementById('userSalesTarget').value = '0';
        document.getElementById('userTargetDate').value = '';
        document.getElementById('userPassword').value = '';
        document.getElementById('userPassword').required = true;
        document.getElementById('passwordRequired').textContent = '*';
        document.getElementById('userRole').onchange = function(){ loadSupervisors(this.value); };
        const roleSel = document.getElementById('userRole');
        roleSel.disabled = !auth.isAdmin;
        if (!auth.isAdmin) roleSel.value = 'marketer';
        roleSel.onchange = function () { loadSupervisors(this.value); };
        loadSupervisors(roleSel.value);
        modalManager.open();
    });
}

export async function openEditUserModal(id) {
    try {
        const response = await fetch(`/api/auth/users/${id}`, {
            headers: auth.getHeaders()
        });

        if (!response.ok) throw new Error('خطا در دریافت اطلاعات کاربر');

        const user = await response.json();

        document.getElementById('userModalTitle').textContent = 'ویرایش کاربر';
        document.getElementById('userSubmitText').textContent = 'ویرایش کاربر';
        document.getElementById('editUserId').value = user.id;
        document.getElementById('userFullName').value = user.full_name || '';
        document.getElementById('userSalesTarget').value = user.sales_target || 0;
        document.getElementById('userTargetDate').value = user.target_date || '';
        document.getElementById('userUsername').value = user.username;
        document.getElementById('userPassword').value = '';
        document.getElementById('userPassword').required = false;
        document.getElementById('passwordRequired').textContent = '(اختیاری)';
        document.getElementById('userRole').value = user.role;
        document.getElementById('userRole').onchange = function () { loadSupervisors(this.value); };
        await loadSupervisors(user.role, user.parent_id);

        window.__userModalManager.open();

    } catch (error) {
        toast.error('خطا: ' + error.message);
    }
}

export async function toggleUserActive(id) {
    if (!confirm('آیا از تغییر وضعیت این کاربر مطمئن هستید؟')) return;

    try {
        const response = await fetch(`/api/auth/users/${id}/toggle-active`, {
            method: 'PATCH',
            headers: auth.getHeaders()
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در تغییر وضعیت');
        }

        toast.success('وضعیت کاربر با موفقیت تغییر کرد');
        await loadUsersTable();

    } catch (error) {
        toast.error('خطا: ' + error.message);
    }
}

export async function deleteUser(id) {
    if (!confirm('⚠️ آیا از حذف این کاربر مطمئن هستید؟ این عملیات قابل بازگشت نیست.')) return;

    try {
        const response = await fetch(`/api/auth/users/${id}`, {
            method: 'DELETE',
            headers: auth.getHeaders()
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در حذف کاربر');
        }

        toast.success('کاربر با موفقیت حذف شد');
        await loadUsersTable();

    } catch (error) {
        toast.error('خطا: ' + error.message);
    }
}

// ============================================
// تنظیم تب‌های تنظیمات
// ============================================

export function setupSettingsTabs() {
    const tabs = document.querySelectorAll('.settings-tab');
    const panels = document.querySelectorAll('.settings-panel');

    tabs.forEach(tab => {
        tab.addEventListener('click', function() {
            const tabName = this.dataset.tab;

            tabs.forEach(t => {
                t.classList.remove('active');
                t.style.borderBottom = '3px solid transparent';
                t.style.color = '#A0A5D0';
            });

            this.classList.add('active');
            this.style.borderBottom = '3px solid #6366F1';
            this.style.color = '#FFFFFF';

            panels.forEach(p => {
                p.style.display = p.dataset.panel === tabName ? 'block' : 'none';
            });

            if (tabName === 'users') {
                loadUsersTable();
            }
        });
    });
}

// ============================================
// تغییر رمز عبور
// ============================================

export function setupChangePassword() {
    const profileForm = document.getElementById('profileForm');
    const passwordForm = document.getElementById('changePasswordForm');
    const imageInput = document.getElementById('profileImageInput');
    const imagePreview = document.getElementById('profileImagePreview');

    let selectedProfileImage = null;

    // دریافت اطلاعات فعلی حساب
    if (profileForm) {
        fetch('/api/auth/me', {
            headers: auth.getHeaders()
        })
        .then(response => {
            if (!response.ok) {
                throw new Error('دریافت اطلاعات حساب ناموفق بود');
            }
            return response.json();
        })
        .then(user => {
            const nameInput = document.getElementById('profileFullName');

            if (nameInput) {
                nameInput.value = user.full_name || '';
            }

            if (imagePreview && user.profile_image) {
                imagePreview.src = user.profile_image;
            }

            selectedProfileImage = user.profile_image || null;
        })
        .catch(error => {
            console.error('خطا در دریافت پروفایل:', error);
        });
    }

    // انتخاب و فشرده‌سازی تصویر
    if (imageInput) {
        imageInput.addEventListener('change', () => {
            const file = imageInput.files?.[0];
            if (!file) return;

            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
                toast.warning('فقط تصاویر JPG، PNG یا WEBP مجاز هستند');
                imageInput.value = '';
                return;
            }

            const reader = new FileReader();

            reader.onload = () => {
                const source = new Image();

                source.onload = () => {
                    const maxSide = 512;
                    const scale = Math.min(
                        1,
                        maxSide / Math.max(source.width, source.height)
                    );

                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.round(source.width * scale));
                    canvas.height = Math.max(1, Math.round(source.height * scale));

                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

                    selectedProfileImage = canvas.toDataURL('image/jpeg', 0.82);

                    if (imagePreview) {
                        imagePreview.src = selectedProfileImage;
                    }
                };

                source.onerror = () => {
                    toast.error('خواندن تصویر ناموفق بود');
                };

                source.src = reader.result;
            };

            reader.onerror = () => {
                toast.error('خواندن فایل تصویر ناموفق بود');
            };

            reader.readAsDataURL(file);
        });
    }

    // ذخیره اطلاعات حساب
    if (profileForm) {
        profileForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const fullName = document
                .getElementById('profileFullName')
                .value.trim();

            if (!fullName) {
                toast.warning('نام و نام خانوادگی را وارد کنید');
                return;
            }

            const saveButton = document.getElementById('saveProfileBtn');
            if (saveButton) saveButton.disabled = true;

            try {
                const response = await fetch('/api/auth/profile', {
                    method: 'PUT',
                    headers: auth.getHeaders(),
                    body: JSON.stringify({
                        full_name: fullName,
                        profile_image: selectedProfileImage
                    })
                });

                const result = await response.json().catch(() => ({}));

                if (!response.ok) {
                    throw new Error(
                        result.detail || 'ذخیره اطلاعات حساب ناموفق بود'
                    );
                }

                if (auth.user) {
                    auth.user.full_name = fullName;
                    auth.user.profile_image = selectedProfileImage;
                }

                updateUserInfo();

                toast.success('اطلاعات حساب با موفقیت ذخیره شد');

            } catch (error) {
                toast.error('خطا: ' + error.message);
            } finally {
                if (saveButton) saveButton.disabled = false;
            }
        });
    }

    // تغییر رمز عبور
    if (passwordForm) {
        passwordForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const current = document.getElementById('currentPassword').value;
            const newPass = document.getElementById('newPassword').value;
            const confirm = document.getElementById('confirmPassword').value;

            if (!current || !newPass || !confirm) {
                toast.warning('همه فیلدها را پر کنید');
                return;
            }

            if (newPass.length < 6) {
                toast.warning('رمز عبور جدید باید حداقل ۶ کاراکتر باشد');
                return;
            }

            if (newPass !== confirm) {
                toast.warning('رمز عبور جدید و تکرار آن مطابقت ندارند');
                return;
            }

            try {
                const response = await fetch('/api/auth/change-password', {
                    method: 'POST',
                    headers: auth.getHeaders(),
                    body: JSON.stringify({
                        current_password: current,
                        new_password: newPass
                    })
                });

                if (!response.ok) {
                    const error = await response.json().catch(() => ({}));
                    throw new Error(
                        error.detail || 'خطا در تغییر رمز عبور'
                    );
                }

                toast.success('رمز عبور با موفقیت تغییر کرد');
                passwordForm.reset();

            } catch (error) {
                toast.error('خطا: ' + error.message);
            }
        });
    }
}

// ============================================
// به‌روزرسانی نشانگرهای دکمه یادآورها
// ============================================

function updateReminderBadges() {
    const total = reminderData.tasks.length + reminderData.invoices.length;
    const badge = document.getElementById('reminderBadge');
    if (badge) {
        if (total > 0) {
            badge.textContent = total > 99 ? '99+' : total;
            badge.style.display = 'inline-block';
        } else {
            badge.style.display = 'none';
        }
    }
}

// ============================================
// نمایش تب مورد نظر
// ============================================

export function showReminderTab(tabName) {
    // به‌روزرسانی تب‌ها
    document.querySelectorAll('.reminder-tab').forEach(tab => {
        tab.classList.remove('active');
        tab.style.borderBottom = '3px solid transparent';
        tab.style.color = '#A0A5D0';
        if (tab.dataset.tab === tabName) {
            tab.classList.add('active');
            tab.style.borderBottom = '3px solid #6366F1';
            tab.style.color = '#FFFFFF';
        }
    });

    // به‌روزرسانی نشانگرهای تب‌ها
    document.getElementById('badgeAll').textContent = toPersianDigits(reminderData.tasks.length + reminderData.invoices.length);
    document.getElementById('badgeTasks').textContent = toPersianDigits(reminderData.tasks.length);
    document.getElementById('badgeInvoices').textContent = toPersianDigits(reminderData.invoices.length);

    // رندر محتوا
    const container = document.getElementById('reminderContent');
    if (!container) return;

    if (tabName === 'all') {
        renderAllReminders(container);
    } else if (tabName === 'tasks') {
        renderTasksReminders(container);
    } else if (tabName === 'invoices') {
        renderInvoicesReminders(container);
    }
}

// ============================================
// رندر همه یادآورها
// ============================================

function renderAllReminders(container) {
    const hasTasks = reminderData.tasks.length > 0;
    const hasInvoices = reminderData.invoices.length > 0;

    if (!hasTasks && !hasInvoices) {
        container.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: #6C7293;">
                <i class="fas fa-check-circle" style="font-size: 48px; display: block; margin-bottom: 15px; color: #4CAF50;"></i>
                <p style="font-size: 16px;">همه چیز مرتب است!</p>
                <p style="font-size: 13px; color: #4A4D6A; margin-top: 5px;">هیچ یادآوری برای امروز وجود ندارد</p>
            </div>
        `;
        return;
    }

    let html = `<div style="display: flex; flex-direction: column; gap: 16px;">`;

    // بخش تسک‌ها
    if (hasTasks) {
        html += `
            <div style="background: rgba(99,102,241,0.05); border-radius: 12px; padding: 12px 16px; border: 1px solid rgba(99,102,241,0.15);">
                <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px; color: #6366F1; font-weight: 600; font-size: 14px;">
                    <i class="fas fa-tasks"></i>
                    تسک‌های امروز (${toPersianDigits(reminderData.tasks.length)})
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px;">
                    ${reminderData.tasks.slice(0, 5).map(task => renderTaskItem(task)).join('')}
                    ${reminderData.tasks.length > 5 ? `
                        <div style="text-align: center; color: #6C7293; font-size: 12px; padding: 4px;">
                            و ${toPersianDigits(reminderData.tasks.length - 5)} مورد دیگر...
                            <button class="reminder-tab-switch" data-tab="tasks" style="
                                background: none;
                                border: none;
                                color: #6366F1;
                                cursor: pointer;
                                font-size: 12px;
                                font-weight: 600;
                                font-family: 'Vazirmatn', sans-serif;
                            ">مشاهده همه</button>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    // بخش فاکتورها
    if (hasInvoices) {
        html += `
            <div style="background: rgba(255,152,0,0.05); border-radius: 12px; padding: 12px 16px; border: 1px solid rgba(255,152,0,0.15);">
                <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px; color: #FF9800; font-weight: 600; font-size: 14px;">
                    <i class="fas fa-file-invoice"></i>
                    فاکتورهای نزدیک به سررسید (${toPersianDigits(reminderData.invoices.length)})
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px;">
                    ${reminderData.invoices.slice(0, 5).map(inv => renderInvoiceItem(inv)).join('')}
                    ${reminderData.invoices.length > 5 ? `
                        <div style="text-align: center; color: #6C7293; font-size: 12px; padding: 4px;">
                            و ${toPersianDigits(reminderData.invoices.length - 5)} مورد دیگر...
                            <button class="reminder-tab-switch" data-tab="invoices" style="
                                background: none;
                                border: none;
                                color: #FF9800;
                                cursor: pointer;
                                font-size: 12px;
                                font-weight: 600;
                                font-family: 'Vazirmatn', sans-serif;
                            ">مشاهده همه</button>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    html += `</div>`;
    container.innerHTML = html;

    // رویدادهای تغییر تب
    container.querySelectorAll('.reminder-tab-switch').forEach(btn => {
        btn.addEventListener('click', function() {
            const tab = this.dataset.tab;
            showReminderTab(tab);
        });
    });

    // رویدادهای دکمه مشاهده فاکتور
    container.querySelectorAll('.reminder-invoice-detail').forEach(btn => {
        btn.addEventListener('click', function() {
            const id = parseInt(this.dataset.id);
            if (id && window.openInvoiceDetail) {
                if (reminderModalManager) reminderModalManager.close();
                setTimeout(() => window.openInvoiceDetail(id), 300);
            }
        });
    });
}

// ============================================
// رندر تسک‌ها (دقیقاً مثل پیگیری‌های امروز)
// ============================================

function renderTasksReminders(container) {
    const tasks = reminderData.tasks;

    if (tasks.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: #6C7293;">
                <i class="fas fa-check-circle" style="font-size: 48px; display: block; margin-bottom: 15px; color: #4CAF50;"></i>
                <p style="font-size: 16px;">هیچ تسک در انتظاری برای امروز وجود ندارد</p>
            </div>
        `;
        return;
    }

    const todayNum = getTodayJalaliNum();
    let html = `<div style="display: flex; flex-direction: column; gap: 8px;">`;

    tasks.forEach(task => {
        const priorityMap = {
            4: { label: 'فوری', color: '#F44336', bg: 'rgba(244,67,54,0.15)' },
            3: { label: 'مهم', color: '#FF9800', bg: 'rgba(255,152,0,0.15)' },
            2: { label: 'عادی', color: '#4CAF50', bg: 'rgba(76,175,80,0.15)' },
            1: { label: 'کم', color: '#9E9E9E', bg: 'rgba(158,158,158,0.15)' }
        };
        const priority = priorityMap[task.priority] || priorityMap[3];
        
        const daysOverdue = getDaysOverdue(task.due_date);
        const isOverdue = daysOverdue > 0;
        const isDueToday = dateStrToNum(task.due_date) === todayNum;
        const customerName = task.customer_name || 'مشتری ناشناس';

        let statusText = '';
        let statusColor = '';
        let borderRight = '';
        if (isOverdue) {
            statusText = `⚠️ دیرکرد ${toPersianDigits(daysOverdue)} روز`;
            statusColor = '#F44336';
            borderRight = 'border-right: 4px solid #F44336;';
        } else if (isDueToday) {
            statusText = '📅 امروز (موعد)';
            statusColor = '#6366F1';
            borderRight = 'border-right: 4px solid #6366F1;';
        } else {
            statusText = '⏰ یادآور امروز';
            statusColor = '#FF9800';
            borderRight = 'border-right: 4px solid #FF9800;';
        }

        html += `
            <div style="
                background: rgba(255,255,255,0.03);
                border: 1px solid rgba(30,33,48,0.3);
                border-radius: 10px;
                padding: 12px 16px;
                ${borderRight}
            ">
                <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                    <span style="color: #FFFFFF; font-weight: 600; font-size: 14px;">${escapeHtml(task.title)}</span>
                    <span style="background: ${priority.bg}; color: ${priority.color}; padding: 2px 10px; border-radius: 10px; font-size: 11px; font-weight: 600;">${priority.label}</span>
                    <span style="color: ${statusColor}; font-size: 12px; font-weight: 600;">${statusText}</span>
                    <span style="color: #6C7293; font-size: 12px;"><i class="fas fa-user" style="margin-left: 4px;"></i> ${escapeHtml(customerName)}</span>
                    <span style="color: #6C7293; font-size: 12px;"><i class="fas fa-calendar-alt" style="margin-left: 4px;"></i> ${task.due_date || '-'}</span>
                </div>
                ${task.note ? `<div style="margin-top: 6px; font-size: 12px; color: #A0A5D0; padding: 6px 10px; background: rgba(255,255,255,0.02); border-radius: 6px;">${escapeHtml(task.note)}</div>` : ''}
            </div>
        `;
    });

    html += `</div>`;
    container.innerHTML = html;

    // رویدادهای دکمه مشاهده فاکتور
    container.querySelectorAll('.reminder-invoice-detail').forEach(btn => {
        btn.addEventListener('click', function() {
            const id = parseInt(this.dataset.id);
            if (id && window.openInvoiceDetail) {
                if (reminderModalManager) reminderModalManager.close();
                setTimeout(() => window.openInvoiceDetail(id), 300);
            }
        });
    });
}

// ============================================
// رندر فاکتورهای نزدیک به سررسید
// ============================================

function renderInvoicesReminders(container) {
    const invoices = reminderData.invoices;

    if (invoices.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: #6C7293;">
                <i class="fas fa-check-circle" style="font-size: 48px; display: block; margin-bottom: 15px; color: #4CAF50;"></i>
                <p style="font-size: 16px;">هیچ فاکتوری نزدیک به سررسید نیست</p>
            </div>
        `;
        return;
    }

    const todayNum = getTodayJalaliNum();
    let html = `<div style="display: flex; flex-direction: column; gap: 8px;">`;

    invoices.forEach(inv => {
        const dueNum = dateStrToNum(inv.due_date);
        const diff = dueNum - todayNum;
        const isOverdue = diff < 0;
        const daysLeft = Math.abs(diff);
        
        const customerName = inv.customer_name || 
                            (inv.first_name || '') + ' ' + (inv.last_name || '') || 
                            'نامشخص';
        
        const status = isOverdue ? 
            `⚠️ ${toPersianDigits(daysLeft)} روز گذشته` : 
            `⏳ ${toPersianDigits(daysLeft)} روز مانده`;
        const statusColor = isOverdue ? '#F44336' : '#FF9800';
        const borderRight = isOverdue ? 'border-right: 4px solid #F44336;' : 'border-right: 4px solid #FF9800;';

        const remaining = (inv.total_price || 0) - (inv.paid_amount || 0);

        html += `
            <div style="
                background: ${isOverdue ? 'rgba(244,67,54,0.05)' : 'rgba(255,152,0,0.05)'};
                border: 1px solid ${isOverdue ? 'rgba(244,67,54,0.2)' : 'rgba(255,152,0,0.2)'};
                border-radius: 10px;
                padding: 12px 16px;
                ${borderRight}
            ">
                <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                    <span style="color: #FFFFFF; font-weight: 600; font-size: 14px;">
                        #${inv.invoice_number}
                    </span>
                    <span style="color: #A0A5D0; font-size: 13px;">
                        <i class="fas fa-user" style="margin-left: 4px;"></i> ${escapeHtml(customerName)}
                    </span>
                    <span style="color: #4CAF50; font-size: 13px; font-weight: 600;">
                        ${toPersianDigits((inv.total_price || 0).toLocaleString())} تومان
                    </span>
                    <span style="color: ${statusColor}; font-size: 12px; font-weight: 600;">${status}</span>
                    ${remaining > 0 ? `
                        <span style="color: #6C7293; font-size: 12px;">
                            باقی‌مانده: ${toPersianDigits(remaining.toLocaleString())} تومان
                        </span>
                    ` : ''}
                    <span style="color: #6C7293; font-size: 12px;">
                        <i class="fas fa-calendar-alt" style="margin-left: 4px;"></i> ${inv.due_date}
                    </span>
                    <button class="reminder-invoice-detail" data-id="${inv.id}" style="
                        background: rgba(99,102,241,0.1);
                        border: 1px solid rgba(99,102,241,0.2);
                        color: #6366F1;
                        padding: 4px 12px;
                        border-radius: 6px;
                        cursor: pointer;
                        font-size: 12px;
                        font-weight: 500;
                        font-family: 'Vazirmatn', sans-serif;
                        transition: all 0.3s ease;
                    ">
                        <i class="fas fa-eye"></i> مشاهده
                    </button>
                </div>
            </div>
        `;
    });

    html += `</div>`;
    container.innerHTML = html;

    // رویدادهای دکمه مشاهده فاکتور
    container.querySelectorAll('.reminder-invoice-detail').forEach(btn => {
        btn.addEventListener('click', function() {
            const id = parseInt(this.dataset.id);
            if (id && window.openInvoiceDetail) {
                if (reminderModalManager) reminderModalManager.close();
                setTimeout(() => window.openInvoiceDetail(id), 300);
            }
        });
    });
}

// ============================================
// توابع کمکی برای رندر آیتم‌ها
// ============================================

function renderTaskItem(task) {
    const priorityMap = {
        4: { label: 'فوری', color: '#F44336', bg: 'rgba(244,67,54,0.15)' },
        3: { label: 'مهم', color: '#FF9800', bg: 'rgba(255,152,0,0.15)' },
        2: { label: 'عادی', color: '#4CAF50', bg: 'rgba(76,175,80,0.15)' },
        1: { label: 'کم', color: '#9E9E9E', bg: 'rgba(158,158,158,0.15)' }
    };
    const priority = priorityMap[task.priority] || priorityMap[3];
    const customerName = task.customer_name || 'مشتری ناشناس';

    return `
        <div style="
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 6px 10px;
            background: rgba(255,255,255,0.02);
            border-radius: 6px;
            flex-wrap: wrap;
        ">
            <span style="color: #FFFFFF; font-weight: 500; font-size: 13px;">${escapeHtml(task.title)}</span>
            <span style="background: ${priority.bg}; color: ${priority.color}; padding: 1px 8px; border-radius: 8px; font-size: 10px; font-weight: 600;">${priority.label}</span>
            <span style="color: #6C7293; font-size: 11px;"><i class="fas fa-user" style="margin-left: 3px;"></i> ${escapeHtml(customerName)}</span>
            <span style="color: #6C7293; font-size: 11px;"><i class="fas fa-calendar-alt" style="margin-left: 3px;"></i> ${task.due_date || '-'}</span>
        </div>
    `;
}

function renderInvoiceItem(inv) {
    const todayNum = getTodayJalaliNum();
    const dueNum = dateStrToNum(inv.due_date);
    const diff = dueNum - todayNum;
    const isOverdue = diff < 0;
    const daysLeft = Math.abs(diff);
    const status = isOverdue ? `⚠️ ${toPersianDigits(daysLeft)} روز گذشته` : `⏳ ${toPersianDigits(daysLeft)} روز مانده`;
    const statusColor = isOverdue ? '#F44336' : '#FF9800';
    const customerName = inv.customer_name || (inv.first_name || '') + ' ' + (inv.last_name || '') || 'نامشخص';

    return `
        <div style="
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 6px 10px;
            background: rgba(255,255,255,0.02);
            border-radius: 6px;
            flex-wrap: wrap;
        ">
            <span style="color: #FFFFFF; font-weight: 500; font-size: 13px;">#${inv.invoice_number}</span>
            <span style="color: #A0A5D0; font-size: 12px;">${escapeHtml(customerName)}</span>
            <span style="color: #4CAF50; font-size: 12px; font-weight: 600;">${toPersianDigits((inv.total_price || 0).toLocaleString())} تومان</span>
            <span style="color: ${statusColor}; font-size: 11px; font-weight: 600;">${status}</span>
            <button class="reminder-invoice-detail" data-id="${inv.id}" style="
                background: none;
                border: none;
                color: #6366F1;
                cursor: pointer;
                font-size: 11px;
                font-family: 'Vazirmatn', sans-serif;
            ">
                <i class="fas fa-eye"></i>
            </button>
        </div>
    `;
}

// ============================================
// تنظیم رویدادهای تب‌ها
// ============================================

export function setupReminderTabs() {
    document.querySelectorAll('.reminder-tab').forEach(tab => {
        const newTab = tab.cloneNode(true);
        tab.parentNode.replaceChild(newTab, tab);
        newTab.addEventListener('click', function() {
            const tabName = this.dataset.tab;
            showReminderTab(tabName);
        });
    });
}

// ============================================
// ============================================
// *********** توابع تاریخ (کمکی) *************
// ============================================
// ============================================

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

function dateStrToNum(dateStr) {
    if (!dateStr) return 0;
    const cleaned = dateStr.replace(/[\/\-]/g, '');
    return parseInt(cleaned) || 0;
}

function getDaysOverdue(dueDateStr) {
    if (!dueDateStr) return 0;
    const todayNum = getTodayJalaliNum();
    const dueNum = dateStrToNum(dueDateStr);
    if (dueNum >= todayNum) return 0;
    
    const dueParts = dueDateStr.split('/').map(Number);
    const todayParts = getTodayJalaliStr().split('/').map(Number);
    if (dueParts.length !== 3 || todayParts.length !== 3) return 0;
    if (dueParts.some(isNaN) || todayParts.some(isNaN)) return 0;
    
    function jalaliToGregorian(jy, jm, jd) {
        jy = parseInt(jy, 10); jm = parseInt(jm, 10); jd = parseInt(jd, 10);
        let gy = jy + 1595;
        let days = -355668 + (365 * jy) + (parseInt(jy / 33) * 8) + parseInt(((jy % 33) + 3) / 4) + jd;
        if (jm < 7) { days += (jm - 1) * 31; } else { days += ((jm - 7) * 30) + 186; }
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
        for (gm = 0; gm < 13 && gd > sal_a[gm]; gm++) { gd -= sal_a[gm]; }
        return [gy2, gm, gd];
    }
    
    const [gy1, gm1, gd1] = jalaliToGregorian(dueParts[0], dueParts[1], dueParts[2]);
    const [gy2, gm2, gd2] = jalaliToGregorian(todayParts[0], todayParts[1], todayParts[2]);
    const d1 = new Date(gy1, gm1 - 1, gd1);
    const d2 = new Date(gy2, gm2 - 1, gd2);
    const diffTime = Math.abs(d2 - d1);
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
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
// ✅ مودال تنظیم دسترسی‌های کاربر
// ============================================
export function setupPermissionsModal() {
    const modal = document.getElementById('permissionsModal');
    if (!modal) return;

    if (window.__permModalManager) window.__permModalManager.destroy();
    window.__permModalManager = new Modal('permissionsModal');

    ['closePermissionsModal', 'cancelPermissionsModal'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            const fresh = el.cloneNode(true);
            el.parentNode.replaceChild(fresh, el);
            fresh.addEventListener('click', () => window.__permModalManager.close());
        }
    });

    const saveBtn = document.getElementById('savePermissionsBtn');
    if (saveBtn) {
        const fresh = saveBtn.cloneNode(true);
        saveBtn.parentNode.replaceChild(fresh, saveBtn);
        fresh.addEventListener('click', saveUserPermissions);
    }
}

window.openPermissionsModal = async function(userId) {
    if (!(auth.isAdmin || auth.hasPermission('user.permissions'))) {
        toast.error('فقط مدیر کل یا کاربر دارای دسترسی «تنظیم دسترسی کاربران» مجاز است');
        return;
    }
    try {
        const response = await fetch(`/api/auth/users/${userId}`, { headers: auth.getHeaders() });
        if (!response.ok) throw new Error('خطا در دریافت اطلاعات کاربر');
        const user = await response.json();
        if (user.role === 'admin') { toast.info('مدیر کل همه دسترسی‌ها را دارد'); return; }

        const catRes = await fetch('/api/auth/permissions', { headers: auth.getHeaders() });
        if (!catRes.ok) throw new Error('خطا در دریافت لیست دسترسی‌ها');
        const catalog = await catRes.json();

        document.getElementById('permUserId').value = user.id;
        document.getElementById('permUserName').textContent = user.full_name || user.username;

        const userPerms = user.permissions || [];
        const defaultPerms = [
            'customer.create',
            'customer.edit',
            'customer.status',
            'customer.task',
            'customer.interaction',
            'funnel.move'
        ];
        
        document.getElementById('permGroupsContainer').innerHTML = catalog.groups.map(group => `
            <div style="margin-bottom:18px;">
                <div style="color:#FFFFFF;font-size:14px;font-weight:700;margin-bottom:10px;">
                    <i class="fas fa-folder-open" style="color:#6366F1;margin-left:6px;"></i>${group.title}
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                    ${group.items.map(item => {
                        // ✅ اگر دسترسی پیش‌فرض است، تیک‌خورده باشد اما قابل تغییر
                        const isDefault = defaultPerms.includes(item.key);
                        const isChecked = isDefault || userPerms.includes(item.key);
                        
                        return `
                            <label style="display:flex;align-items:center;gap:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(139,146,155,0.15);border-radius:10px;padding:10px 14px;cursor:pointer;${isDefault ? 'background:rgba(76,175,80,0.05);border-color:rgba(76,175,80,0.2);' : ''}">
                                <input type="checkbox" class="perm-checkbox" value="${item.key}" ${isChecked ? 'checked' : ''} style="width:17px;height:17px;accent-color:#6366F1;cursor:pointer;">
                                <span style="color:#A0A5D0;font-size:13px;">${item.label}${isDefault ? ' <span style="color:#4CAF50;font-size:10px;">(پیش‌فرض)</span>' : ''}</span>
                            </label>
                        `;
                    }).join('')}
                </div>
            </div>
        `).join('');

        window.__permModalManager.open();
    } catch (error) {
        toast.error(error.message);
    }
};

async function saveUserPermissions() {
    const userId = document.getElementById('permUserId').value;
    if (!userId) return;

    const permissions = Array.from(document.querySelectorAll('#permGroupsContainer .perm-checkbox:checked')).map(cb => cb.value);
    const btn = document.getElementById('savePermissionsBtn');
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ذخیره...';

    try {
        const response = await fetch(`/api/auth/users/${userId}/permissions`, {
            method: 'PUT',
            headers: auth.getHeaders(),
            body: JSON.stringify({ permissions })
        });
        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || 'خطا در ذخیره دسترسی‌ها');
        }
        toast.success('دسترسی‌ها ذخیره شد ✅');
        window.__permModalManager.close();
        await loadUsersTable();
    } catch (error) {
        toast.error('خطا: ' + error.message);
    } finally {
        btn.disabled = false;
        btn.innerHTML = orig;
    }
}

async function loadSupervisors(role, selectedId) {
    const group = document.getElementById('userParentGroup');
    const sel = document.getElementById('userParent');
    if (!group || !sel) return;

    if (role === 'admin') {
        group.style.display = 'none';
        sel.innerHTML = '<option value="">—</option>';
        sel.value = '';
        return;
    }

    group.style.display = '';
    sel.disabled = true;
    sel.innerHTML = '<option value="">در حال بارگذاری...</option>';

    try {
        const res = await fetch(`/api/auth/supervisors?role=${encodeURIComponent(role)}`, {
            headers: auth.getHeaders()
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            sel.innerHTML = '<option value="">خطا در دریافت لیست</option>';
            toast.error(err.detail || `خطا ${res.status} در دریافت بالاسری‌ها`);
            return;
        }

        const list = await res.json();
        sel.innerHTML = '<option value="">انتخاب بالاسری...</option>';

        if (!list.length) {
            const need = role === 'manager' ? 'مدیر کل' : 'مدیر';
            sel.innerHTML = `<option value="">ابتدا یک ${need} بسازید</option>`;
            toast.warning(`هیچ ${need} فعالی وجود ندارد. اول یک ${need} بساز.`);
            return;
        }

        list.forEach(u => {
            const o = document.createElement('option');
            o.value = u.id;
            o.textContent = `${u.full_name} (${u.username})`;
            sel.appendChild(o);
        });

        if (selectedId) sel.value = String(selectedId);
        sel.disabled = !auth.isAdmin;

    } catch (e) {
        sel.innerHTML = '<option value="">خطا در ارتباط با سرور</option>';
        toast.error('خطا در دریافت لیست بالاسری‌ها');
    }
}

// ============================================
// ✅ مدیریت مودال حذف پیشرفته کاربر
// ============================================
window.openDeleteConfirmModal = async function(userId, userName) {
    const modal = document.getElementById('deleteUserConfirmModal');
    if (!modal) return;

    document.getElementById('deleteTargetUserName').textContent = userName;
    document.getElementById('deleteTargetUserId').value = userId;

    // ریست کردن UI
    const summaryDiv = document.getElementById('deleteDataSummary');
    summaryDiv.innerHTML = '';
    summaryDiv.style.display = 'none';
    document.getElementById('deleteNoDataMessage').style.display = 'none';
    document.getElementById('transferOptionContainer').style.display = 'none';

    if (window.__deleteConfirmModalManager) window.__deleteConfirmModalManager.destroy();
    window.__deleteConfirmModalManager = new Modal('deleteUserConfirmModal');
    window.__deleteConfirmModalManager.open();

    try {
        const res = await fetch(`/api/auth/users/${userId}/dependencies`, { headers: auth.getHeaders() });
        if (!res.ok) throw new Error('خطا');
        const deps = await res.json();

        let hasAnyData = false;
        let summaryHTML = '<div style="display: flex; flex-direction: column; gap: 10px;">';

        // ۱. نمایش فقط اگر مشتری دارد
        if (deps.customers_count > 0) {
            hasAnyData = true;
            summaryHTML += `
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="color: #A0A5D0; font-size: 13px;"><i class="fas fa-users" style="margin-left: 8px; color: #6366F1;"></i>مشتریان (به همراه تسک‌ها و تعاملات)</span>
                    <span style="color: #FFFFFF; font-weight: 700; background: rgba(99,102,241,0.2); padding: 2px 10px; border-radius: 12px; font-size: 12px;">${Number(deps.customers_count).toLocaleString('fa-IR')} مورد</span>
                </div>`;
        }

        // ۲. نمایش فقط اگر فاکتور دارد
        if (deps.invoices_count > 0) {
            hasAnyData = true;
            summaryHTML += `
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="color: #A0A5D0; font-size: 13px;"><i class="fas fa-file-invoice" style="margin-left: 8px; color: #FF9800;"></i>فاکتورها (تمامی وضعیت‌ها)</span>
                    <span style="color: #FFFFFF; font-weight: 700; background: rgba(255,152,0,0.2); padding: 2px 10px; border-radius: 12px; font-size: 12px;">${Number(deps.invoices_count).toLocaleString('fa-IR')} مورد</span>
                </div>`;
        }

        // ۳. نمایش فقط اگر زیرمجموعه دارد
        if (deps.subordinates_count > 0) {
            hasAnyData = true;
            summaryHTML += `
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="color: #A0A5D0; font-size: 13px;"><i class="fas fa-sitemap" style="margin-left: 8px; color: #10b981;"></i>کاربران زیرمجموعه</span>
                    <span style="color: #FFFFFF; font-weight: 700; background: rgba(16,185,129,0.2); padding: 2px 10px; border-radius: 12px; font-size: 12px;">${Number(deps.subordinates_count).toLocaleString('fa-IR')} نفر</span>
                </div>`;
        }

        summaryHTML += '</div>';

        if (hasAnyData) {
            summaryDiv.innerHTML = summaryHTML;
            summaryDiv.style.display = 'block';
            document.getElementById('transferOptionContainer').style.display = 'block';

            // پر کردن لیست کاربران برای انتقال
            const select = document.getElementById('transferToUser');
            select.innerHTML = '<option value="">انتخاب کاربر مقصد...</option>';
            
            const usersRes = await fetch('/api/auth/users', { headers: auth.getHeaders() });
            if (usersRes.ok) {
                const allUsers = await usersRes.json();
                allUsers.forEach(u => {
                    if (u.id !== userId && u.is_active) {
                        const opt = document.createElement('option');
                        opt.value = u.username;
                        const roleText = u.role === 'admin' ? 'مدیر کل' : u.role === 'manager' ? 'مدیر' : 'بازاریاب';
                        opt.textContent = `${u.full_name || u.username} (${roleText})`;
                        select.appendChild(opt);
                    }
                });
            }
        } else {
            // اگر هیچ داده‌ای نداشت، پیام سبز را نشان بده و گزینه حذف کامل را پیش‌فرض کن
            document.getElementById('deleteNoDataMessage').style.display = 'block';
            document.querySelector('input[name="deleteAction"][value="cascade"]').checked = true;
        }

    } catch (error) {
        console.error('❌ خطا در دریافت وابستگی‌ها:', error);
        toast.error('خطا در بارگذاری اطلاعات کاربر');
        window.__deleteConfirmModalManager.close();
    }
};

export function setupDeleteUserModal() {
    const modal = document.getElementById('deleteUserConfirmModal');
    if (!modal) return;

    const radioButtons = modal.querySelectorAll('input[name="deleteAction"]');
    const transferContainer = document.getElementById('transferUserSelectContainer');
    
    radioButtons.forEach(radio => {
        radio.addEventListener('change', function() {
            transferContainer.style.display = this.value === 'transfer' ? 'block' : 'none';
        });
    });

    ['closeDeleteConfirmModal', 'cancelDeleteConfirm'].forEach(id => {
        const el = modal.querySelector(`#${id}`);
        if (el) {
            const newEl = el.cloneNode(true);
            el.parentNode.replaceChild(newEl, el);
            newEl.addEventListener('click', () => {
                if (window.__deleteConfirmModalManager) window.__deleteConfirmModalManager.close();
            });
        }
    });

    const confirmBtn = document.getElementById('confirmDeleteBtn');
    if (confirmBtn) {
        const newConfirmBtn = confirmBtn.cloneNode(true);
        confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);
        
        newConfirmBtn.addEventListener('click', async function() {
            const userId = document.getElementById('deleteTargetUserId').value;
            const action = modal.querySelector('input[name="deleteAction"]:checked').value;
            const transferTo = document.getElementById('transferToUser').value;

            if (action === 'transfer' && !transferTo) {
                toast.warning('لطفاً کاربر مقصد را برای انتقال انتخاب کنید');
                return;
            }

            if (action === 'cascade' && !confirm('⚠️ آیا مطمئن هستید؟ تمامی مشتریان و داده‌های این کاربر برای همیشه حذف خواهند شد!')) {
                return;
            }

            newConfirmBtn.disabled = true;
            newConfirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال حذف...';

            try {
                const url = new URL(`/api/auth/users/${userId}`, window.location.origin);
                if (action === 'cascade') url.searchParams.append('cascade', 'true');
                if (action === 'transfer' && transferTo) url.searchParams.append('transfer_to', transferTo);

                const res = await fetch(url.toString(), { method: 'DELETE', headers: auth.getHeaders() });
                if (!res.ok) {
                    const err = await res.json();
                    throw new Error(err.detail || 'خطا در حذف کاربر');
                }

                toast.success('کاربر با موفقیت حذف شد');
                if (window.__deleteConfirmModalManager) window.__deleteConfirmModalManager.close();
                
                // رفرش جدول کاربران (اگر تابع در scope موجود باشد)
                if (typeof window.loadUsersTableRefresh === 'function') {
                    window.loadUsersTableRefresh();
                } else {
                    location.reload(); // فال‌بک مطمئن
                }
            } catch (error) {
                toast.error('خطا: ' + error.message);
            } finally {
                newConfirmBtn.disabled = false;
                newConfirmBtn.innerHTML = '<i class="fas fa-trash"></i> تأیید و حذف';
            }
        });
    }
}

// ============================================
// ✅ توابع تکمیلی مورد نیاز app.js
// ============================================

export function updateUserInfo() {
    const user = auth.user;
    if (!user) return;

    const userNameEl = document.getElementById('currentUserName');
    const userRoleEl = document.getElementById('currentUserRole');
    const userAvatarEl = document.getElementById('currentUserAvatar');

    // نمایش نام کاربر
    if (userNameEl) {
        userNameEl.textContent = user.full_name || user.username;
    }

    // نمایش نقش کاربر
    if (userRoleEl) {
        const roleMap = {
            'superadmin': 'سوپر ادمین',
            'admin': 'مدیر کل',
            'manager': 'مدیر',
            'marketer': 'بازاریاب'
        };

        userRoleEl.textContent = roleMap[user.role] || user.role;
    }

    // نمایش تصویر پروفایل
    if (userAvatarEl) {
        if (user.profile_image) {
            userAvatarEl.innerHTML = '';

            const img = document.createElement('img');
            img.src = user.profile_image;
            img.alt = 'تصویر پروفایل';
            img.style.width = '100%';
            img.style.height = '100%';
            img.style.objectFit = 'cover';
            img.style.borderRadius = '50%';

            img.onerror = () => {
                userAvatarEl.innerHTML = '<i class="fas fa-user"></i>';
            };

            userAvatarEl.appendChild(img);
        } else {
            userAvatarEl.innerHTML = '<i class="fas fa-user"></i>';
        }
    }
}

export function setupMenuByRole() {
    const user = auth.user;
    if (!user) return;

    const allMenuItems = document.querySelectorAll('.sidebar-nav ul li');

    if (user.role === 'superadmin') {
        // ✅ سوپر ادمین فقط منوی مدیریت مجموعه‌ها را ببیند
        allMenuItems.forEach(item => {
            if (item.getAttribute('data-role') === 'superadmin') {
                item.style.display = 'list-item';
            } else {
                item.style.display = 'none';
            }
        });
    } else {
        // منطق قبلی برای کاربران عادی (مخفی کردن منوی سوپر ادمین)
        const superadminItems = document.querySelectorAll('[data-role="superadmin"]');
        superadminItems.forEach(el => el.style.display = 'none');

        // مدیریت آیتم‌های مخصوص مدیر کل
        const adminItems = document.querySelectorAll('[data-role="admin"]');
        if (user.role === 'admin') {
            adminItems.forEach(el => el.style.display = 'list-item');
        } else {
            adminItems.forEach(el => el.style.display = 'none');
        }
    }
}