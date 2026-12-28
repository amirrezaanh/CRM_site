// pages/2.customers.js
'use strict';

import { toast, Modal, initPersianDatepicker } from '../js/components.js';
import { provinces, citiesByProvince } from '../js/iran-cities.js';
import { getCustomers, addCustomer, updateCustomer, deleteCustomer, getCustomerById, createTask } from '../js/api.js';
import { auth } from '../js/auth.js';

let allCustomers = [];
let currentPage = 1;
const ITEMS_PER_PAGE = 10;
let isSubmitting = false;

let allCustomersOriginal = [];   // داده اصلی بدون فیلتر
let currentCustomerType = 'all'; // تب فعال: all | lead | opportunity | customer

// ============================================ */
// متغیرهای تاریخچه تعاملات
// ============================================ */
let allInteractions = [];
let historyCurrentPage = 1;
const HISTORY_ITEMS_PER_PAGE = 10;
let currentHistoryCustomerId = null;

export async function loadCustomers(container) {
    await loadCustomersData();
    setupCustomerSearch();
    setupCustomerModal();
    setupDetailsModal();
    setupTaskModal();
    setupInteractionModal();
}

async function loadCustomersData() {
    try {
        const result = await getCustomers();
        allCustomersOriginal = result.data || [];
        allCustomers = [...allCustomersOriginal];  // کپی برای فیلتر
        currentPage = 1;
        updateTabCounts();   // ✅ اضافه کن
        renderCustomersTable();
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا در دریافت مشتریان');
    }
}

// وضعیت‌های مربوط به هر نوع
const STATUS_GROUPS = {
    lead: [
        'جدید',
        'تماس اولیه',
        'نیازسنجی شده'
    ],
    opportunity: [
        'پیگیری',
        'پیش فاکتور ارسال شده',
        'در انتظار پرداخت'
    ],
    customer: [
        'فروش موفق',
        'باخت'
    ]
};

function getStatusesByType(type) {
    if (type === 'all') {
        return [
            ...STATUS_GROUPS.lead,
            ...STATUS_GROUPS.opportunity,
            ...STATUS_GROUPS.customer
        ];
    }
    return STATUS_GROUPS[type] || [];
}

function isCustomerOfType(customer, type) {
    if (type === 'all') return true;
    const statuses = getStatusesByType(type);
    return statuses.includes(customer.status);
}

function filterByCustomerType(customers, type) {
    if (type === 'all') return customers;
    return customers.filter(c => isCustomerOfType(c, type));
}

function updateTabCounts() {
    const counts = {
        all: allCustomersOriginal.length,
        lead: 0,
        opportunity: 0,
        customer: 0
    };
    
    allCustomersOriginal.forEach(c => {
        if (STATUS_GROUPS.lead.includes(c.status)) counts.lead++;
        if (STATUS_GROUPS.opportunity.includes(c.status)) counts.opportunity++;
        if (STATUS_GROUPS.customer.includes(c.status)) counts.customer++;
    });
    
    // به‌روزرسانی DOM
    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = toPersianDigits(value);
    };
    
    setText('tabCountAll', counts.all);
    setText('tabCountLead', counts.lead);
    setText('tabCountOpportunity', counts.opportunity);
    setText('tabCountCustomer', counts.customer);
}

function switchCustomerTypeTab(type) {
    currentCustomerType = type;
    currentPage = 1;
    
    // به‌روزرسانی ظاهر تب‌ها
    document.querySelectorAll('.customer-type-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.type === type);
    });
    
    // اعمال فیلتر نوع روی داده‌های فعلی (با حفظ فیلترهای جستجو)
    applyCustomerTypeFilter();
}

function applyCustomerTypeFilter() {
    // اگر کاربر جستجو کرده، همه داده‌ها در allCustomers هستن
    // پس فقط نوع رو روشون اعمال میکنیم
    const filtered = filterByCustomerType(allCustomersOriginal, currentCustomerType);
    allCustomers = filtered;
    currentPage = 1;
    renderCustomersTable();
}

function renderCustomersTable() {
    const tbody = document.getElementById('customersTableBody');
    if (!tbody) return;

    const totalItems = allCustomers.length;
    const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE) || 1;
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = Math.min(startIndex + ITEMS_PER_PAGE, totalItems);
    const pageItems = allCustomers.slice(startIndex, endIndex);

    const getStatusClass = (status) => {
        const map = {
            'جدید': 'new', 'تماس اولیه': 'first-contact', 'نیازسنجی شده': 'need-analysis',
            'پیگیری': 'follow-up', 'پیش فاکتور ارسال شده': 'proforma-sent',
            'در انتظار پرداخت': 'waiting-payment', 'فروش موفق': 'won', 'باخت': 'lost'
        };
        return map[status] || 'new';
    };

    if (pageItems.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; padding: 30px; color: #6C7293;">
                    <i class="fas fa-users" style="font-size: 32px; display: block; margin-bottom: 10px; color: #1E2130;"></i>
                    هیچ مشتری‌ای ثبت نشده است
                </td>
            </tr>
        `;
    } else {
        const rows = pageItems.map(c => {
            const fullName = `${c.first_name} ${c.last_name}`;
            const statusClass = getStatusClass(c.status);
            return `
                <tr data-customer-id="${c.id}">
                    <td>${fullName}</td>
                    <td>${toPersianDigits(c.phone) || '-'}</td>
                    <td>${c.city || '-'}</td>
                    <td><span class="status-badge ${statusClass}">${c.status || 'جدید'}</span></td>
                    <td><span class="representative-badge">${c.representative || 'admin'}</span></td>
                    <td>${c.date || '-'}</td>
                    <td>
                        <div class="action-buttons">
                            <button class="action-btn details" data-action="details" title="جزئیات"><i class="fas fa-eye"></i></button>
                            ${auth.hasPermission('customer.edit') ? `<button class="action-btn edit" data-action="edit" title="ویرایش"><i class="fas fa-edit"></i></button>` : ''}
                            ${auth.hasPermission('customer.task') ? `<button class="action-btn task" data-action="task" title="ایجاد تسک" style="color: #FF9800;"><i class="fas fa-tasks"></i></button>` : ''}
                            ${auth.hasPermission('customer.interaction') ? `<button class="action-btn interaction" data-action="interaction" title="مدیریت تعاملات" style="color: #10b981;"><i class="fas fa-comments"></i></button>` : ''}
                            ${auth.hasPermission('customer.delete') ? `<button class="action-btn delete" data-action="delete" title="حذف"><i class="fas fa-trash"></i></button>` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
        tbody.innerHTML = rows;

        tbody.querySelectorAll('.action-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                const row = this.closest('tr');
                const id = parseInt(row.dataset.customerId);
                const action = this.dataset.action;
                if (action === 'details') window.showDetails(id);
                else if (action === 'edit') window.editCustomer(id);
                else if (action === 'task') window.openTaskModal(id);
                else if (action === 'interaction') window.openInteractionModal(id);
                else if (action === 'delete') window.deleteCustomerHandler(id);
            });
        });
    }

    const countElement = document.querySelector('.table-count');
    if (countElement) countElement.textContent = toPersianDigits(totalItems);
    updatePagination(totalItems, totalPages);
}

function updatePagination(totalItems, totalPages) {
    const infoElement = document.getElementById('paginationInfo');
    const buttonsContainer = document.getElementById('paginationButtons');
    if (!infoElement || !buttonsContainer) return;

    const start = (currentPage - 1) * ITEMS_PER_PAGE + 1;
    const end = Math.min(currentPage * ITEMS_PER_PAGE, totalItems);

    if (totalItems === 0) {
        infoElement.textContent = 'هیچ مشتری‌ای ثبت نشده است';
    } else {
        infoElement.textContent = `نمایش ${toPersianDigits(start)} تا ${toPersianDigits(end)} از ${toPersianDigits(totalItems)} مشتری`;
    }

    let buttons = '';
    buttons += `<button class="page-btn" onclick="window.goToPage(${currentPage - 1})" ${currentPage <= 1 ? 'disabled' : ''}><i class="fas fa-chevron-right"></i></button>`;

    const maxVisiblePages = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
    let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
    if (endPage - startPage < maxVisiblePages - 1) startPage = Math.max(1, endPage - maxVisiblePages + 1);

    if (startPage > 1) {
        buttons += `<button class="page-btn" onclick="window.goToPage(1)">۱</button>`;
        if (startPage > 2) buttons += `<button class="page-btn" disabled>...</button>`;
    }

    for (let i = startPage; i <= endPage; i++) {
        buttons += `<button class="page-btn ${i === currentPage ? 'active' : ''}" onclick="window.goToPage(${i})">${toPersianDigits(i)}</button>`;
    }

    if (endPage < totalPages) {
        if (endPage < totalPages - 1) buttons += `<button class="page-btn" disabled>...</button>`;
        buttons += `<button class="page-btn" onclick="window.goToPage(${totalPages})">${toPersianDigits(totalPages)}</button>`;
    }

    buttons += `<button class="page-btn" onclick="window.goToPage(${currentPage + 1})" ${currentPage >= totalPages ? 'disabled' : ''}><i class="fas fa-chevron-left"></i></button>`;
    buttonsContainer.innerHTML = buttons;
}

window.goToPage = function(page) {
    const totalPages = Math.ceil(allCustomers.length / ITEMS_PER_PAGE) || 1;
    if (page < 1 || page > totalPages) return;
    currentPage = page;
    renderCustomersTable();
};

// ============================================ */
// توابع setup (بدون تغییر)
// ============================================ */

function setupCustomerSearch() {
    const searchBtn = document.getElementById('searchBtn');
    const resetBtn = document.getElementById('resetBtn');
    const filterProvince = document.getElementById('filterProvince');
    
    const btnExport = document.getElementById('btnExportExcel');
    if (btnExport) btnExport.addEventListener('click', exportToExcel);

    const dateFromInput = document.getElementById('filterDateFrom');
    const dateToInput = document.getElementById('filterDateTo');
    if (dateFromInput) initPersianDatepicker('#filterDateFrom');
    if (dateToInput) initPersianDatepicker('#filterDateTo');

    if (filterProvince) {
        filterProvince.innerHTML = '<option value="">همه استان‌ها</option>';
        provinces.forEach(p => {
            const o = document.createElement('option');
            o.value = p;
            o.textContent = p;
            filterProvince.appendChild(o);
        });

        filterProvince.addEventListener('change', function() {
            const citySelect = document.getElementById('filterCity');
            citySelect.innerHTML = '<option value="">همه شهرها</option>';
            if (this.value && citiesByProvince[this.value]) {
                citiesByProvince[this.value].forEach(c => {
                    const o = document.createElement('option');
                    o.value = c;
                    o.textContent = c;
                    citySelect.appendChild(o);
                });
            }
        });
    }

    // ✅ تابع جستجو - حالا از allCustomersOriginal استفاده میکند
    async function performSearch() {
        const keyword = document.getElementById('searchKeyword')?.value || '';
        const status = document.getElementById('filterStatus')?.value || '';
        const province = document.getElementById('filterProvince')?.value || '';
        const city = document.getElementById('filterCity')?.value || '';
        const representative = document.getElementById('filterRepresentative')?.value || '';
        const dateFrom = document.getElementById('filterDateFrom')?.value || '';
        const dateTo = document.getElementById('filterDateTo')?.value || '';

        const dateToNumber = (dateStr) => {
            if (!dateStr) return 0;
            const cleaned = dateStr.replace(/[\/\-]/g, '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
            return parseInt(cleaned) || 0;
        };

        // ✅ شروع از داده اصلی (نه داده فیلتر شده قبلی)
        let filtered = [...allCustomersOriginal];
        
        // ✅ اول فیلتر نوع رو اعمال کن
        filtered = filterByCustomerType(filtered, currentCustomerType);
        
        // بعد فیلترهای جستجو
        if (keyword) {
            const kw = keyword.trim().toLowerCase();
            filtered = filtered.filter(c =>
                (c.first_name || '').toLowerCase().includes(kw) ||
                (c.last_name || '').toLowerCase().includes(kw) ||
                (c.phone || '').includes(kw)
            );
        }
        if (status) filtered = filtered.filter(c => c.status === status);
        if (province) filtered = filtered.filter(c => c.province === province);
        if (city) filtered = filtered.filter(c => c.city === city);
        if (representative) filtered = filtered.filter(c => c.representative === representative);
        if (dateFrom) {
            const dateFromNum = dateToNumber(dateFrom);
            filtered = filtered.filter(c => { 
                if (!c.date) return false; 
                const cDateNum = dateToNumber(c.date); 
                return cDateNum >= dateFromNum; 
            });
        }
        if (dateTo) {
            const dateToNum = dateToNumber(dateTo);
            filtered = filtered.filter(c => { 
                if (!c.date) return false; 
                const cDateNum = dateToNumber(c.date); 
                return cDateNum <= dateToNum; 
            });
        }

        allCustomers = filtered;
        currentPage = 1;
        renderCustomersTable();
    }

    if (searchBtn) searchBtn.addEventListener('click', performSearch);
    
    if (resetBtn) {
        resetBtn.addEventListener('click', function() {
            document.getElementById('searchKeyword').value = '';
            document.getElementById('filterStatus').value = '';
            document.getElementById('filterProvince').value = '';
            document.getElementById('filterCity').innerHTML = '<option value="">همه شهرها</option>';
            document.getElementById('filterRepresentative').value = '';
            document.getElementById('filterDateFrom').value = '';
            document.getElementById('filterDateTo').value = '';
            
            // ✅ ریست کامل داده‌ها
            allCustomers = [...allCustomersOriginal];
            allCustomers = filterByCustomerType(allCustomers, currentCustomerType);
            currentPage = 1;
            renderCustomersTable();
        });
    }
    
    // ✅ تنظیم رویداد تب‌ها
    setupCustomerTypeTabs();
}

// ============================================ */
// ✅ تنظیم رویدادهای تب‌ها                     */
// ============================================ */
function setupCustomerTypeTabs() {
    document.querySelectorAll('.customer-type-tab').forEach(tab => {
        // حذف لیسنرهای قبلی با clone
        const newTab = tab.cloneNode(true);
        tab.parentNode.replaceChild(newTab, tab);
        
        newTab.addEventListener('click', function() {
            const type = this.dataset.type;
            if (type === currentCustomerType) return;
            switchCustomerTypeTab(type);
        });
    });
}

function exportToExcel() {
    const btn = document.querySelector('.btn-excel');
    if (!btn) return;
    const originalHTML = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال آماده‌سازی...';
    btn.disabled = true;
    try {
        const rows = document.querySelectorAll('#customersTableBody tr');
        if (rows.length === 0 || (rows.length === 1 && rows[0].querySelector('td[colspan]'))) {
            toast.warning('هیچ داده‌ای برای خروجی وجود ندارد');
            btn.innerHTML = originalHTML;
            btn.disabled = false;
            return;
        }
        let csv = '\uFEFF';
        csv += 'نام و نام خانوادگی,تلفن,شهر,وضعیت,نماینده,تاریخ ثبت\n';
        rows.forEach(row => {
            const cells = row.querySelectorAll('td');
            if (cells.length >= 6) {
                const name = (cells[0].textContent || '').trim().replace(/"/g, '""');
                const phone = (cells[1].textContent || '').trim().replace(/"/g, '""');
                const city = (cells[2].textContent || '').trim().replace(/"/g, '""');
                const status = (cells[3].textContent || '').trim().replace(/"/g, '""');
                const rep = (cells[4].textContent || '').trim().replace(/"/g, '""');
                const date = (cells[5].textContent || '').trim().replace(/"/g, '""');
                csv += `"${name}","${phone}","${city}","${status}","${rep}","${date}"\n`;
            }
        });
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        const now = new Date();
        const dateStr = now.toLocaleDateString('fa-IR').replace(/\//g, '-');
        link.setAttribute('href', url);
        link.setAttribute('download', `مشتریان_${dateStr}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        toast.success('فایل با موفقیت دانلود شد');
    } catch (error) {
        console.error('Error:', error);
        toast.error('خطا در ایجاد فایل');
    } finally {
        btn.innerHTML = originalHTML;
        btn.disabled = false;
    }
}

function setupCustomerModal() {
    const modal = document.getElementById('addCustomerModal');
    const form = document.getElementById('addCustomerForm');
    if (!modal || !form) return;

    if (window.__customerModalManager) window.__customerModalManager.destroy();
    const modalManager = new Modal('addCustomerModal');
    window.__customerModalManager = modalManager;

    const repSelect = form.querySelector('#formRepresentative');
    const repLabel = document.getElementById('formRepresentativeLabel');
    let usersList = [];

    // ✅ بارگذاری لیست کاربران از سرور
    async function loadUsersForAssignment() {
        const currentUser = auth.user || auth.currentUser || {};
        
        // اگر بازاریاب است، اصلا درخواست نده و فقط نام خودش را در لیست بگذار
        if (currentUser.role !== 'admin' && currentUser.role !== 'manager') {
            usersList = [{ 
                username: currentUser.username || 'admin', 
                full_name: currentUser.full_name || 'نماینده فعلی', 
                role: currentUser.role 
            }];
            return;
        }

        try {
            const res = await fetch('/api/auth/users', { headers: auth.getHeaders() });
            if (!res.ok) throw new Error('خطا');
            usersList = await res.json();
        } catch (e) {
            console.error("❌ خطا در دریافت لیست کاربران:", e);
            usersList = [{ username: 'admin', full_name: 'مدیر سیستم', role: 'admin' }];
        }
    }

    // ✅ پر کردن سلکت باکس نماینده
    function populateRepSelect(selectedValue = '') {
        if (!repSelect) return;
        repSelect.innerHTML = '<option value="">انتخاب کنید...</option>';
        usersList.forEach(u => {
            const roleText = u.role === 'admin' ? '(مدیر کل)' : u.role === 'manager' ? '(مدیر)' : '(بازاریاب)';
            const name = u.full_name || u.username;
            const option = document.createElement('option');
            option.value = u.username;
            option.textContent = `${name} ${roleText}`;
            if (u.username === selectedValue) {
                option.selected = true;
            }
            repSelect.appendChild(option);
        });
    }

    // اجرای اولیه برای گرفتن لیست کاربران
    loadUsersForAssignment().then(() => populateRepSelect('admin'));

    // ✅ پر کردن استان‌ها به صورت مستقیم (بدون نیاز به تابع خارجی)
    const provSel = form.querySelector('#formProvince');
    if (provSel) {
        provSel.innerHTML = '<option value="">انتخاب استان...</option>';
        provinces.forEach(p => {
            const o = document.createElement('option');
            o.value = p;
            o.textContent = p;
            provSel.appendChild(o);
        });
        
        // رویداد تغییر استان برای پر کردن شهرها
        const newProvSel = provSel.cloneNode(true);
        provSel.parentNode.replaceChild(newProvSel, provSel);
        newProvSel.addEventListener('change', function() {
            const citySel = form.querySelector('#formCity');
            if (citySel) {
                citySel.innerHTML = '<option value="">ابتدا استان را انتخاب کنید...</option>';
                if (this.value && citiesByProvince[this.value]) {
                    citiesByProvince[this.value].forEach(c => {
                        const o = document.createElement('option');
                        o.value = c;
                        o.textContent = c;
                        citySel.appendChild(o);
                    });
                }
            }
        });
    }

    function resetForm() {
        form.reset();
        const el = (id) => form.querySelector(`#${id}`);
        if (el('editCustomerId')) el('editCustomerId').value = '';
        if (el('formDate')) el('formDate').value = getTodayJalali();
        isSubmitting = false;
    }

    function fillForm(data) {
        const el = (id) => form.querySelector(`#${id}`);
        if (el('editCustomerId')) el('editCustomerId').value = data.id || '';
        if (el('formFirstName')) el('formFirstName').value = data.first_name || '';
        if (el('formLastName')) el('formLastName').value = data.last_name || '';
        if (el('formPhone')) el('formPhone').value = data.phone || '';
        if (el('formNationalCode')) el('formNationalCode').value = data.national_code || '';
        
        const provEl = el('formProvince');
        if (provEl) provEl.value = data.province || '';
        
        // ✅ پر کردن شهرها بر اساس استان انتخاب شده در حالت ویرایش
        if (data.province && citiesByProvince[data.province]) {
            const citySel = el('formCity');
            if (citySel) {
                citySel.innerHTML = '<option value="">انتخاب شهر...</option>';
                citiesByProvince[data.province].forEach(c => {
                    const o = document.createElement('option');
                    o.value = c;
                    o.textContent = c;
                    if (c === data.city) o.selected = true;
                    citySel.appendChild(o);
                });
            }
        } else {
            const citySel = el('formCity');
            if (citySel) citySel.value = data.city || '';
        }

        if (el('formCategory')) el('formCategory').value = data.category || '';
        if (el('formBusiness')) el('formBusiness').value = data.business || '';
        if (el('formPostalCode')) el('formPostalCode').value = data.postal_code || '';
        if (el('formStatus')) el('formStatus').value = data.status || 'جدید';
        if (el('formAddress')) el('formAddress').value = data.address || '';
        if (el('formRepresentative')) el('formRepresentative').value = data.representative || 'admin';
    }

    function openModal(title, data) {
        resetForm();
        const titleEl = document.getElementById('modalTitle');
        const submitBtn = document.getElementById('submitBtnText');
        
        const currentUser = auth.user || auth.currentUser || {};
        const isAdminOrManager = currentUser.role === 'admin' || currentUser.role === 'manager';

        // ✅ مدیریت نمایش فیلد واگذاری بر اساس نقش کاربر
        if (repLabel && repSelect) {
            if (isAdminOrManager) {
                repLabel.style.display = 'flex';
                repSelect.style.display = 'block';
                repSelect.removeAttribute('required'); // اطمینان از فعال بودن
                
                if (title === 'افزودن مشتری جدید') {
                    repLabel.querySelector('span').textContent = 'واگذاری اولیه مشتری';
                } else {
                    repLabel.querySelector('span').textContent = 'واگذاری مشتری';
                }
            } else {
                // ✅ مخفی کردن کامل برای بازاریاب‌ها و حذف required برای جلوگیری از خطای مرورگر
                repLabel.style.display = 'none';
                repSelect.style.display = 'none';
                repSelect.removeAttribute('required'); 
                
                // تنظیم مقدار پیش‌فرض تا در بک‌اند به درستی ارسال شود
                if (data) {
                    repSelect.value = data.representative || currentUser.username;
                } else {
                    repSelect.value = currentUser.username || 'admin';
                }
            }
        }

        if (titleEl) titleEl.textContent = title;
        if (submitBtn) {
            submitBtn.textContent = title === 'افزودن مشتری جدید' ? 'ذخیره مشتری' : 'ویرایش مشتری';
        }
        
        if (data) {
            fillForm(data);
        } else {
            if (isAdminOrManager && repSelect) {
                repSelect.value = currentUser.username || 'admin';
            }
        }
        
        isSubmitting = false;
        modalManager.open();
    }

    window.editCustomer = function(id) {
        const customer = allCustomers.find(c => c.id === id);
        if (customer) openModal('ویرایش مشتری', customer);
        else toast.error('مشتری یافت نشد');
    };

    const openBtn = document.getElementById('openAddModal');
    if (openBtn) {
        const newOpenBtn = openBtn.cloneNode(true);
        openBtn.parentNode.replaceChild(newOpenBtn, openBtn);
        newOpenBtn.addEventListener('click', () => openModal('افزودن مشتری جدید', null));
    }

    const closeBtn = modal.querySelector('#closeModal');
    if (closeBtn) {
        const newCloseBtn = closeBtn.cloneNode(true);
        closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);
        newCloseBtn.addEventListener('click', () => modalManager.close());
    }

    const cancelBtn = modal.querySelector('#cancelModal');
    if (cancelBtn) {
        const newCancelBtn = cancelBtn.cloneNode(true);
        cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
        newCancelBtn.addEventListener('click', () => modalManager.close());
    }
    
    form.addEventListener('submit', async function(e) {
        e.preventDefault();
        if (isSubmitting) return;
        
        const el = (id) => form.querySelector(`#${id}`);
        const editId = el('editCustomerId')?.value || '';
        const isEdit = editId !== '';

        const data = {
            first_name: el('formFirstName')?.value.trim() || '',
            last_name: el('formLastName')?.value.trim() || '',
            phone: el('formPhone')?.value.trim() || '',
            national_code: el('formNationalCode')?.value.trim() || '',
            province: el('formProvince')?.value || '',
            city: el('formCity')?.value || '',
            category: el('formCategory')?.value || '',
            business: el('formBusiness')?.value.trim() || '',
            postal_code: el('formPostalCode')?.value.trim() || '',
            status: el('formStatus')?.value || 'جدید',
            representative: el('formRepresentative')?.value || 'admin',
            date: el('formDate')?.value || getTodayJalali(),
            product: '',
            price: 0,
            birth_date: '',
            address: el('formAddress')?.value.trim() || ''
        };

        if (!data.first_name || !data.last_name) { toast.warning('نام و نام خانوادگی الزامی است'); return; }
        if (!data.phone) { toast.warning('شماره تلفن الزامی است'); return; }
        if (!data.province || !data.city) { toast.warning('استان و شهر را انتخاب کنید'); return; }
        if (!data.representative) { toast.warning('لطفاً نماینده (واگذاری) را مشخص کنید'); return; }

        isSubmitting = true;

        try {
            const saveBtn = form.querySelector('.btn-save');
            if (saveBtn) {
                saveBtn.disabled = true;
                saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ثبت...';
            }

            if (isEdit) {
                await updateCustomer(editId, data);
                toast.success('مشتری با موفقیت ویرایش و واگذار شد');
            } else {
                await addCustomer(data);
                toast.success('مشتری با موفقیت ثبت شد');
            }

            setTimeout(() => { modalManager.close(); }, 100);
            setTimeout(async () => { await loadCustomersData(); }, 350);
            
        } catch (error) {
            toast.error('خطا: ' + error.message);
            isSubmitting = false;
            const saveBtn = form.querySelector('.btn-save');
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.innerHTML = isEdit ? '<i class="fas fa-save"></i> ویرایش مشتری' : '<i class="fas fa-save"></i> ذخیره مشتری';
            }
        } finally {
            setTimeout(() => {
                isSubmitting = false;
                const saveBtn = form.querySelector('.btn-save');
                if (saveBtn) {
                    saveBtn.disabled = false;
                    saveBtn.innerHTML = isEdit ? '<i class="fas fa-save"></i> ویرایش مشتری' : '<i class="fas fa-save"></i> ذخیره مشتری';
                }
            }, 500);
        }
    });
}

function setupDetailsModal() {
    const modal = document.getElementById('detailsModal');
    if (!modal) return;

    if (window.__detailsModalManager) window.__detailsModalManager.destroy();
    const modalManager = new Modal('detailsModal');
    window.__detailsModalManager = modalManager;

    const closeModal = () => modalManager.close();

    ['closeDetailsModal', 'closeDetailsBtn'].forEach(id => {
        const el = modal.querySelector(`#${id}`);
        if (el) {
            const newEl = el.cloneNode(true);
            el.parentNode.replaceChild(newEl, el);
            newEl.addEventListener('click', closeModal);
        }
    });

    const editBtn = modal.querySelector('#editFromDetails');
    if (editBtn) {
        const newEditBtn = editBtn.cloneNode(true);
        editBtn.parentNode.replaceChild(newEditBtn, editBtn);
        newEditBtn.addEventListener('click', function() {
            const customerId = this.dataset.customerId;
            if (customerId) {
                modalManager.close();
                setTimeout(() => window.editCustomer(parseInt(customerId)), 300);
            }
        });
    }
}

window.showDetails = async function(id) {
    try {
        const customer = await getCustomerById(id);
        if (!customer) { toast.error('خطا در دریافت اطلاعات'); return; }

        const modal = document.getElementById('detailsModal');
        const modalManager = window.__detailsModalManager;
        if (!modal || !modalManager) { toast.error('خطا در نمایش جزئیات'); return; }

        const fullName = `${customer.first_name} ${customer.last_name}`;
        document.getElementById('detailsFullName').textContent = fullName;
        document.getElementById('detailsDate').textContent = customer.date || '-';
        document.getElementById('detailsRepresentative').textContent = customer.representative || 'admin';
        const initials = (customer.first_name?.charAt(0) || '') + (customer.last_name?.charAt(0) || '');
        document.getElementById('detailsInitials').textContent = initials || '??';

        const statusMap = {
            'جدید': { cls: 'status-active', icon: 'fa-plus-circle' },
            'تماس اولیه': { cls: 'status-waiting', icon: 'fa-phone' },
            'نیازسنجی شده': { cls: 'status-waiting', icon: 'fa-clipboard-list' },
            'پیگیری': { cls: 'status-waiting', icon: 'fa-clock' },
            'پیش فاکتور ارسال شده': { cls: 'status-waiting', icon: 'fa-file-invoice' },
            'در انتظار پرداخت': { cls: 'status-waiting', icon: 'fa-hourglass-half' },
            'فروش موفق': { cls: 'status-won', icon: 'fa-check-circle' },
            'باخت': { cls: 'status-lost', icon: 'fa-times-circle' }
        };
        const si = statusMap[customer.status] || statusMap['جدید'];
        const badge = document.getElementById('detailsStatus');
        badge.className = `meta-badge ${si.cls}`;
        badge.innerHTML = `<i class="fas ${si.icon}"></i> ${customer.status || 'جدید'}`;

        const getStatusClass = (s) => ({
            'جدید': 'new', 'تماس اولیه': 'first-contact', 'نیازسنجی شده': 'need-analysis',
            'پیگیری': 'follow-up', 'پیش فاکتور ارسال شده': 'proforma-sent',
            'در انتظار پرداخت': 'waiting-payment', 'فروش موفق': 'won', 'باخت': 'lost'
        }[s] || 'new');

        document.getElementById('detailsContent').innerHTML = `
            <div class="details-section">
                <div class="details-section-title"><i class="fas fa-user"></i> اطلاعات شخصی</div>
                <div class="details-grid">
                    <div class="details-item"><span class="label">نام</span><span class="value">${customer.first_name || '-'}</span></div>
                    <div class="details-item"><span class="label">نام خانوادگی</span><span class="value">${customer.last_name || '-'}</span></div>
                    <div class="details-item"><span class="label">تلفن</span><span class="value">${toPersianDigits(customer.phone)}</span></div>
                    <div class="details-item"><span class="label">کد ملی</span><span class="value">${toPersianDigits(customer.national_code)}</span></div>
                </div>
            </div>
            <div class="details-section">
                <div class="details-section-title"><i class="fas fa-map-marker-alt"></i> موقعیت مکانی</div>
                <div class="details-grid">
                    <div class="details-item"><span class="label">استان</span><span class="value">${customer.province || '-'}</span></div>
                    <div class="details-item"><span class="label">شهر</span><span class="value">${customer.city || '-'}</span></div>
                    <div class="details-item full-width"><span class="label">آدرس</span><span class="value address-value">${customer.address || 'ثبت نشده'}</span></div>
                </div>
            </div>
            <div class="details-section">
                <div class="details-section-title"><i class="fas fa-briefcase"></i> اطلاعات کسب و کار</div>
                <div class="details-grid">
                    <div class="details-item"><span class="label">دسته شغلی</span><span class="value">${customer.category || '-'}</span></div>
                    <div class="details-item"><span class="label">نام فروشگاه</span><span class="value">${customer.business || '-'}</span></div>
                    <div class="details-item"><span class="label">کد پستی</span><span class="value">${toPersianDigits(customer.postal_code)}</span></div>
                    <div class="details-item"><span class="label">وضعیت</span><span class="value"><span class="details-status-badge ${getStatusClass(customer.status)}">${customer.status || 'جدید'}</span></span></div>
                </div>
            </div>
            <div class="details-section">
                <div class="details-section-title"><i class="fas fa-info-circle"></i> اطلاعات ثبت</div>
                <div class="details-grid">
                    <div class="details-item"><span class="label">تاریخ ثبت</span><span class="value">${customer.date || '-'}</span></div>
                    <div class="details-item"><span class="label">نماینده</span><span class="value">${customer.representative || '-'}</span></div>
                    <div class="details-item"><span class="label">شناسه</span><span class="value">#${toPersianDigits(customer.id)}</span></div>
                </div>
            </div>
        `;

        const editBtn = document.getElementById('editFromDetails');
        if (editBtn) editBtn.dataset.customerId = customer.id;

        modalManager.open();
    } catch (error) {
        toast.error('خطا: ' + error.message);
    }
};

window.deleteCustomerHandler = async function(id) {
    if (!confirm('آیا از حذف این مشتری مطمئن هستید؟')) return;
    try {
        await deleteCustomer(id);
        toast.success('مشتری با موفقیت حذف شد');
        await loadCustomersData();
    } catch (error) {
        toast.error('خطا در حذف: ' + error.message);
    }
};

// ============================================ */
// ✅ مودال ایجاد تسک جدید                      */
// ============================================ */

function setupTaskModal() {
    const modal = document.getElementById('taskModal');
    const form = document.getElementById('taskForm');
    if (!modal || !form) return;

    if (window.__taskModalManager) window.__taskModalManager.destroy();
    const modalManager = new Modal('taskModal');
    window.__taskModalManager = modalManager;

    ['closeTaskModal', 'cancelTaskModal'].forEach(id => {
        const el = modal.querySelector(`#${id}`);
        if (el) {
            const newEl = el.cloneNode(true);
            el.parentNode.replaceChild(newEl, el);
            newEl.addEventListener('click', () => modalManager.close());
        }
    });

    setTimeout(() => {
        initPersianDatepicker('#taskDueDate');
        initPersianDatepicker('#taskReminder');
    }, 100);

    form.addEventListener('submit', async function(e) {
        e.preventDefault();

        const customerId = document.getElementById('taskCustomerId')?.value;
        if (!customerId) {
            toast.error('شناسه مشتری یافت نشد');
            return;
        }

        const title = document.getElementById('taskTitle')?.value.trim();
        const type = document.getElementById('taskType')?.value;
        const priority = document.getElementById('taskPriority')?.value;
        const dueDate = document.getElementById('taskDueDate')?.value.trim();
        const reminder = document.getElementById('taskReminder')?.value.trim();
        const note = document.getElementById('taskNote')?.value.trim();

        if (!title) { toast.warning('عنوان تسک الزامی است'); return; }
        if (!type) { toast.warning('نوع پیگیری الزامی است'); return; }
        if (!dueDate) { toast.warning('موعد انجام الزامی است'); return; }

        try {
            const data = {
                customer_id: parseInt(customerId),
                title: title,
                type: type,
                priority: parseInt(priority),
                due_date: dueDate,
                reminder: reminder || '',
                note: note || ''
            };
            
            await createTask(data);
            toast.success(`✅ تسک "${title}" با موفقیت ایجاد شد`);
            modalManager.close();
            form.reset();
            document.getElementById('taskDueDate').value = '';
            document.getElementById('taskReminder').value = '';
            
        } catch (error) {
            toast.error('خطا در ایجاد تسک: ' + error.message);
        }
    });

    window.openTaskModal = function(customerId) {
        const customer = allCustomers.find(c => c.id === customerId);
        if (!customer) {
            toast.error('مشتری یافت نشد');
            return;
        }

        document.getElementById('taskCustomerId').value = customer.id;
        document.getElementById('taskCustomerName').textContent = `${customer.first_name} ${customer.last_name}`;
        document.getElementById('taskCustomerPhone').textContent = customer.phone || '-';
        document.getElementById('taskCustomerCity').textContent = customer.city || '-';
        document.getElementById('taskCustomerStatus').textContent = customer.status || 'جدید';

        document.getElementById('taskTitle').value = '';
        document.getElementById('taskType').value = '';
        document.getElementById('taskPriority').value = '3';
        document.getElementById('taskDueDate').value = '';
        document.getElementById('taskReminder').value = '';
        document.getElementById('taskNote').value = '';

        const today = getTodayJalali();
        document.getElementById('taskDueDate').value = today;

        modalManager.open();
    };
}

// ============================================ */
// ✅ مودال تعاملات (با دو تب)                  */
// ============================================ */

function setupInteractionModal() {
    const modal = document.getElementById('interactionModal');
    const form = document.getElementById('interactionForm');
    if (!modal || !form) return;

    if (window.__interactionModalManager) window.__interactionModalManager.destroy();
    const modalManager = new Modal('interactionModal');
    window.__interactionModalManager = modalManager;

    // دکمه‌های بستن
    ['closeInteractionModal', 'cancelInteractionModal'].forEach(id => {
        const el = modal.querySelector(`#${id}`);
        if (el) {
            const newEl = el.cloneNode(true);
            el.parentNode.replaceChild(newEl, el);
            newEl.addEventListener('click', () => modalManager.close());
        }
    });

    // ثبت تعامل جدید
    form.addEventListener('submit', async function(e) {
        e.preventDefault();

        const customerId = document.getElementById('interactionCustomerId')?.value;
        if (!customerId) {
            toast.error('شناسه مشتری یافت نشد');
            return;
        }

        const type = document.getElementById('interactionType')?.value;
        const result = document.getElementById('interactionResult')?.value;
        const note = document.getElementById('interactionNote')?.value.trim();

        if (!type) { toast.warning('نوع تعامل را انتخاب کنید'); return; }
        if (!result) { toast.warning('نتیجه تعامل را انتخاب کنید'); return; }

        try {
            const data = {
                customer_id: parseInt(customerId),
                type: type,
                result: result,
                note: note || '',
                date: getTodayJalali()
            };

            const response = await fetch('/api/interactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.detail || 'خطا در ثبت تعامل');
            }

            toast.success(`✅ تعامل "${type}" با موفقیت ثبت شد`);
            form.reset();
            document.getElementById('interactionNote').value = '';
            
            // اگر در تب تاریخچه هستیم، آن را به‌روزرسانی کن
            const activeTab = document.querySelector('.interaction-tab.active');
            if (activeTab && activeTab.dataset.tab === 'history') {
                await loadInteractionHistory(currentHistoryCustomerId);
            } else {
                // به‌روزرسانی نشانگر
                await updateInteractionBadge(currentHistoryCustomerId);
            }

        } catch (error) {
            toast.error('خطا در ثبت تعامل: ' + error.message);
        }
    });

    // رویدادهای تب‌ها
    document.querySelectorAll('.interaction-tab').forEach(tab => {
        const newTab = tab.cloneNode(true);
        tab.parentNode.replaceChild(newTab, tab);
        newTab.addEventListener('click', function() {
            const tabName = this.dataset.tab;
            switchInteractionTab(tabName);
        });
    });

    // حذف همه تعاملات
    document.getElementById('clearAllInteractions')?.addEventListener('click', async function() {
        if (!confirm('آیا از حذف تمام تعاملات این مشتری مطمئن هستید؟')) return;
        const customerId = currentHistoryCustomerId;
        if (!customerId) return;
        
        try {
            const response = await fetch(`/api/interactions/customer/${customerId}/clear`, {
                method: 'DELETE'
            });
            
            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.detail || 'خطا در حذف تعاملات');
            }
            
            toast.success('تمامی تعاملات با موفقیت حذف شدند');
            await loadInteractionHistory(customerId);
            await updateInteractionBadge(customerId);
        } catch (error) {
            toast.error('خطا: ' + error.message);
        }
    });

    // خروجی اکسل تاریخچه
    document.getElementById('exportInteractionsExcel')?.addEventListener('click', function() {
        exportInteractionsToExcel();
    });

    // تابع باز کردن مودال
    window.openInteractionModal = function(customerId) {
        const customer = allCustomers.find(c => c.id === customerId);
        if (!customer) {
            toast.error('مشتری یافت نشد');
            return;
        }

        currentHistoryCustomerId = customer.id;
        
        document.getElementById('interactionCustomerId').value = customer.id;
        document.getElementById('interactionCustomerName').textContent = `${customer.first_name} ${customer.last_name}`;
        document.getElementById('interactionCustomerPhone').textContent = customer.phone || '-';
        document.getElementById('interactionCustomerStatus').textContent = customer.status || 'جدید';

        // ریست فرم
        document.getElementById('interactionType').value = '';
        document.getElementById('interactionResult').value = '';
        document.getElementById('interactionNote').value = '';

        // رفتن به تب ثبت تعامل جدید
        switchInteractionTab('new');
        
        // بارگذاری تاریخچه در پس‌زمینه
        loadInteractionHistory(customerId);
        
        modalManager.open();
    };
}

// ============================================ */
// توابع مدیریت تب‌ها و تاریخچه                */
// ============================================ */

function switchInteractionTab(tabName) {
    // به‌روزرسانی تب‌ها
    document.querySelectorAll('.interaction-tab').forEach(tab => {
        tab.classList.remove('active');
        tab.style.borderBottom = '3px solid transparent';
        tab.style.color = '#A0A5D0';
        if (tab.dataset.tab === tabName) {
            tab.classList.add('active');
            tab.style.borderBottom = '3px solid #6366F1';
            tab.style.color = '#FFFFFF';
        }
    });

    // به‌روزرسانی پنل‌ها
    document.querySelectorAll('.interaction-tab-panel').forEach(panel => {
        panel.style.display = 'none';
        if (panel.dataset.panel === tabName) {
            panel.style.display = 'block';
        }
    });

    // تغییر دکمه فوتر
    const footer = document.getElementById('interactionModalFooter');
    const submitBtn = document.getElementById('interactionSubmitBtn');
    const submitText = document.getElementById('interactionSubmitText');
    
    if (tabName === 'new') {
        if (submitBtn) {
            submitBtn.style.display = 'flex';
            submitBtn.style.background = '#6366F1';
            submitBtn.style.color = '#FFFFFF';
        }
        if (submitText) submitText.textContent = 'ثبت تعامل';
    } else {
        if (submitBtn) {
            submitBtn.style.display = 'none';
        }
    }

    // اگر تب تاریخچه است، داده‌ها را بارگذاری کن
    if (tabName === 'history' && currentHistoryCustomerId) {
        loadInteractionHistory(currentHistoryCustomerId);
    }
}

async function loadInteractionHistory(customerId) {
    if (!customerId) return;
    
    const container = document.getElementById('interactionsHistoryList');
    if (!container) return;
    
    try {
        const response = await fetch(`/api/interactions/customer/${customerId}`);
        if (!response.ok) throw new Error('خطا در دریافت تاریخچه');
        
        allInteractions = await response.json();
        
        // به‌روزرسانی نشانگر
        document.getElementById('interactionBadge').textContent = toPersianDigits(allInteractions.length);
        document.getElementById('historyTotal').textContent = `${toPersianDigits(allInteractions.length)} تعامل`;
        
        // ریست صفحه
        historyCurrentPage = 1;
        renderInteractionHistory();
        
    } catch (error) {
        console.error('❌ خطا:', error);
        container.innerHTML = `
            <div style="text-align: center; padding: 30px; color: #EF4444;">
                <i class="fas fa-exclamation-circle" style="font-size: 24px; display: block; margin-bottom: 10px;"></i>
                <p>خطا در بارگذاری تاریخچه</p>
            </div>
        `;
    }
}

function renderInteractionHistory() {
    const container = document.getElementById('interactionsHistoryList');
    if (!container) return;
    
    const totalItems = allInteractions.length;
    const totalPages = Math.ceil(totalItems / HISTORY_ITEMS_PER_PAGE) || 1;
    
    if (historyCurrentPage > totalPages) historyCurrentPage = totalPages;
    if (historyCurrentPage < 1) historyCurrentPage = 1;
    
    const startIndex = (historyCurrentPage - 1) * HISTORY_ITEMS_PER_PAGE;
    const endIndex = Math.min(startIndex + HISTORY_ITEMS_PER_PAGE, totalItems);
    const pageItems = allInteractions.slice(startIndex, endIndex);
    
    if (totalItems === 0) {
        container.innerHTML = `
            <div style="text-align: center; padding: 40px 20px; color: #6C7293;">
                <i class="fas fa-inbox" style="font-size: 36px; display: block; margin-bottom: 12px; color: #1E2130;"></i>
                <p style="font-size: 15px;">هیچ تعاملی ثبت نشده است</p>
                <p style="font-size: 12px; color: #4A4D6A; margin-top: 4px;">از تب "ثبت تعامل جدید" استفاده کنید</p>
            </div>
        `;
        updateHistoryPagination(totalItems, totalPages);
        return;
    }
    
    let html = `<div style="display: flex; flex-direction: column; gap: 8px;">`;
    
    pageItems.forEach((interaction, index) => {
        const realIndex = startIndex + index + 1;
        const typeIcon = getInteractionIcon(interaction.type);
        const resultColor = getResultColor(interaction.result);
        
        html += `
            <div style="
                background: rgba(255,255,255,0.02);
                border: 1px solid rgba(30,33,48,0.3);
                border-radius: 10px;
                padding: 12px 16px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                flex-wrap: wrap;
            ">
                <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; flex: 1;">
                    <span style="color: #6C7293; font-size: 12px; min-width: 30px;">${toPersianDigits(realIndex)}</span>
                    <span style="color: #6366F1; font-size: 14px;">
                        <i class="fas ${typeIcon}"></i>
                    </span>
                    <span style="color: #FFFFFF; font-weight: 500; font-size: 13px;">${escapeHtml(interaction.type)}</span>
                    <span style="color: ${resultColor}; font-size: 13px; font-weight: 500;">
                        <i class="fas fa-arrow-left" style="margin-left: 4px; font-size: 11px;"></i>
                        ${escapeHtml(interaction.result)}
                    </span>
                    ${interaction.description ? `
                        <span style="color: #6C7293; font-size: 12px; background: rgba(255,255,255,0.03); padding: 2px 10px; border-radius: 12px;">
                            ${escapeHtml(interaction.description)}
                        </span>
                    ` : ''}
                    <span style="color: #4A4D6A; font-size: 11px;">
                        <i class="fas fa-calendar-alt" style="margin-left: 4px;"></i>
                        ${interaction.date || '-'}
                    </span>
                </div>
                <button class="delete-interaction-btn" data-id="${interaction.id}" style="
                    background: none;
                    border: none;
                    color: #6C7293;
                    cursor: pointer;
                    padding: 4px 8px;
                    border-radius: 6px;
                    transition: all 0.3s ease;
                    font-size: 14px;
                    flex-shrink: 0;
                " title="حذف تعامل">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        `;
    });
    
    html += `</div>`;
    container.innerHTML = html;
    
    // رویداد حذف تعامل
    container.querySelectorAll('.delete-interaction-btn').forEach(btn => {
        btn.addEventListener('click', async function() {
            const id = parseInt(this.dataset.id);
            await deleteInteraction(id);
        });
    });
    
    updateHistoryPagination(totalItems, totalPages);
}

function updateHistoryPagination(totalItems, totalPages) {
    const infoEl = document.getElementById('historyPaginationInfo');
    const buttonsEl = document.getElementById('historyPaginationButtons');
    if (!infoEl || !buttonsEl) return;
    
    if (totalItems === 0) {
        infoEl.textContent = 'تعاملی برای این مشتری وجود ندارد...';
        buttonsEl.innerHTML = '';
        return;
    }
    
    const start = (historyCurrentPage - 1) * HISTORY_ITEMS_PER_PAGE + 1;
    const end = Math.min(historyCurrentPage * HISTORY_ITEMS_PER_PAGE, totalItems);
    
    infoEl.textContent = `نمایش ${toPersianDigits(start)} تا ${toPersianDigits(end)} از ${toPersianDigits(totalItems)} تعامل`;
    
    let buttons = '';
    buttons += `<button class="page-btn" onclick="window.goToHistoryPage(${historyCurrentPage - 1})" ${historyCurrentPage <= 1 ? 'disabled' : ''}><i class="fas fa-chevron-right"></i></button>`;
    
    const maxVisible = 5;
    let startPage = Math.max(1, historyCurrentPage - Math.floor(maxVisible / 2));
    let endPage = Math.min(totalPages, startPage + maxVisible - 1);
    if (endPage - startPage < maxVisible - 1) startPage = Math.max(1, endPage - maxVisible + 1);
    
    if (startPage > 1) {
        buttons += `<button class="page-btn" onclick="window.goToHistoryPage(1)">۱</button>`;
        if (startPage > 2) buttons += `<button class="page-btn" disabled>...</button>`;
    }
    
    for (let i = startPage; i <= endPage; i++) {
        buttons += `<button class="page-btn ${i === historyCurrentPage ? 'active' : ''}" onclick="window.goToHistoryPage(${i})">${toPersianDigits(i)}</button>`;
    }
    
    if (endPage < totalPages) {
        if (endPage < totalPages - 1) buttons += `<button class="page-btn" disabled>...</button>`;
        buttons += `<button class="page-btn" onclick="window.goToHistoryPage(${totalPages})">${toPersianDigits(totalPages)}</button>`;
    }
    
    buttons += `<button class="page-btn" onclick="window.goToHistoryPage(${historyCurrentPage + 1})" ${historyCurrentPage >= totalPages ? 'disabled' : ''}><i class="fas fa-chevron-left"></i></button>`;
    buttonsEl.innerHTML = buttons;
}

window.goToHistoryPage = function(page) {
    const totalPages = Math.ceil(allInteractions.length / HISTORY_ITEMS_PER_PAGE) || 1;
    if (page < 1 || page > totalPages) return;
    historyCurrentPage = page;
    renderInteractionHistory();
};

async function deleteInteraction(id) {
    if (!confirm('آیا از حذف این تعامل مطمئن هستید؟')) return;
    
    try {
        const response = await fetch(`/api/interactions/${id}`, {
            method: 'DELETE'
        });
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در حذف تعامل');
        }
        
        toast.success('تعامل با موفقیت حذف شد');
        await loadInteractionHistory(currentHistoryCustomerId);
        await updateInteractionBadge(currentHistoryCustomerId);
        
    } catch (error) {
        toast.error('خطا: ' + error.message);
    }
}

async function updateInteractionBadge(customerId) {
    if (!customerId) return;
    try {
        const response = await fetch(`/api/interactions/customer/${customerId}`);
        if (!response.ok) return;
        const data = await response.json();
        document.getElementById('interactionBadge').textContent = toPersianDigits(data.length);
    } catch (error) {
        console.error('خطا در به‌روزرسانی نشانگر:', error);
    }
}

function getInteractionIcon(type) {
    const map = {
        'تماس': 'fa-phone',
        'واتساپ': 'fa-whatsapp',
        'پیامک': 'fa-sms',
        'جلسه': 'fa-handshake',
        'حضوری': 'fa-user-check',
        'پیش فاکتور': 'fa-file-invoice',
        'پرداخت': 'fa-coins',
        'سایر': 'fa-ellipsis-h'
    };
    return map[type] || 'fa-comment';
}

function getResultColor(result) {
    const map = {
        'پاسخ نداد': '#F44336',
        'نیاز به زمان': '#FF9800',
        'درخواست پیش فاکتور': '#2196F3',
        'درخواست جلسه': '#9C27B0',
        'درحال مذاکره': '#00BCD4',
        'در انتظار پرداخت': '#FFC107',
        'خرید شد': '#4CAF50',
        'کنسل شد': '#F44336'
    };
    return map[result] || '#A0A5D0';
}

function exportInteractionsToExcel() {
    if (allInteractions.length === 0) {
        toast.warning('هیچ داده‌ای برای خروجی وجود ندارد');
        return;
    }
    
    let csv = '\uFEFF';
    csv += 'ردیف,نوع تعامل,نتیجه,توضیحات,تاریخ\n';
    allInteractions.forEach((item, index) => {
        csv += `"${toPersianDigits(index + 1)}","${item.type}","${item.result}","${item.description || ''}","${item.date || '-'}"\n`;
    });
    
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const dateStr = now.toLocaleDateString('fa-IR').replace(/\//g, '-');
    link.setAttribute('href', url);
    link.setAttribute('download', `تعاملات_${dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('فایل با موفقیت دانلود شد');
}

// ============================================ */
// توابع کمکی                                   */
// ============================================ */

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