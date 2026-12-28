// pages/7.invoices.js
'use strict';

import { toast, Modal, initPersianDatepicker } from '../js/components.js';
import { auth } from '../js/auth.js';

const API_BASE = '/api';

let allInvoices = [];
let currentPage = 1;
const ITEMS_PER_PAGE = 10;

// ============================================
// تابع اصلی بارگذاری صفحه
// ============================================
export async function loadInvoices(container) {
    await loadInvoicesData();
    setupFilters();
    setupModals();
}

// ============================================
// بارگذاری داده‌های فاکتورها
// ============================================
async function loadInvoicesData() {
    try {
        const response = await fetch(`${API_BASE}/invoices?page=1&limit=999`);
        if (!response.ok) throw new Error('خطا در دریافت فاکتورها');
        const result = await response.json();
        allInvoices = result.data || [];
        currentPage = 1;
        renderInvoicesTable();
        updateStats();
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا در دریافت فاکتورها');
    }
}

// ============================================
// رندر جدول فاکتورها
// ============================================
function renderInvoicesTable() {
    const tbody = document.getElementById('invoicesTableBody');
    if (!tbody) return;

    const totalItems = allInvoices.length;
    const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE) || 1;
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = Math.min(startIndex + ITEMS_PER_PAGE, totalItems);
    const pageItems = allInvoices.slice(startIndex, endIndex);

    const getCustomerName = (inv) => {
        if (inv.customer_name) return inv.customer_name;
        if (inv.first_name || inv.last_name) {
            return `${inv.first_name || ''} ${inv.last_name || ''}`.trim();
        }
        return 'نامشخص';
    };

    const getStatusBadge = (status) => {
        const map = {
            'پرداخت نشده': 'unpaid',
            'تسویه ناقص': 'partial',
            'تسویه کامل': 'paid',
            'مرجوعی': 'returned',
            'ابطال شده': 'cancelled'
        };
        const cls = map[status] || 'unpaid';
        return `<span class="status-badge-invoice ${cls}">${status || 'نامشخص'}</span>`;
    };

    if (pageItems.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align:center;padding:30px;color:#6C7293;">
                    <i class="fas fa-file-invoice" style="font-size:32px;display:block;margin-bottom:10px;color:#1E2130;"></i>
                    هیچ فاکتوری ثبت نشده است
                </td>
            </tr>
        `;
    } else {
        const rows = pageItems.map(inv => {
            const status = getInvoiceStatus(inv);
            const customerName = getCustomerName(inv);
            
            // تعیین وضعیت‌های قابل عملیات
            const canEdit    = (status === 'پرداخت نشده' || status === 'تسویه ناقص') && auth.hasPermission('invoice.edit');
            const canReturn  = status !== 'مرجوعی' && status !== 'ابطال شده' && auth.hasPermission('invoice.return');
            const canPayment = (status === 'پرداخت نشده' || status === 'تسویه ناقص') && auth.hasPermission('invoice.payment');
            const canDelete  = (status === 'پرداخت نشده' || status === 'تسویه ناقص') && auth.hasPermission('invoice.delete');
            
            return `
                <tr data-invoice-id="${inv.id}">
                    <td style="font-weight:600;color:#FFFFFF;">${toPersianDigits(inv.invoice_number)}</td>
                    <td>${customerName}</td>
                    <td>${inv.date || '-'}</td>
                    <td style="font-size: 13px; color: #A0A5D0;">${row.created_by || '-'}</td>
                    <td style="color:#4CAF50;font-weight:600;">${toPersianDigits(formatNumber(inv.total_price))} تومان</td>
                    <td>${getStatusBadge(status)}</td>
                    <td>
                        <div class="action-buttons" style="gap:4px;flex-wrap:wrap;">
                            <button class="action-btn details" data-action="details" title="جزئیات">
                                <i class="fas fa-eye"></i>
                            </button>
                            ${status !== 'ابطال شده' ? `
                                <button class="action-btn" data-action="pdf" title="PDF" style="color:#2196F3;">
                                    <i class="fas fa-file-pdf"></i>
                                </button>
                            ` : ''}
                            ${canReturn ? `
                                <button class="action-btn" data-action="return" title="مرجوعی" style="color:#FF9800;">
                                    <i class="fas fa-undo"></i>
                                </button>
                            ` : ''}
                            ${canEdit ? `
                                <button class="action-btn edit" data-action="edit" title="ویرایش">
                                    <i class="fas fa-edit"></i>
                                </button>
                            ` : ''}
                            ${canPayment ? `
                                <button class="action-btn" data-action="payment" title="تسویه" style="color:#4CAF50;">
                                    <i class="fas fa-hand-holding-usd"></i>
                                </button>
                            ` : ''}
                            ${canDelete ? `  <!-- ✅ دکمه حذف -->
                                <button class="action-btn" data-action="delete" title="حذف" style="color:#EF4444;">
                                    <i class="fas fa-trash"></i>
                                </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
        tbody.innerHTML = rows;
    }

    // رویدادهای دکمه‌ها
    tbody.querySelectorAll('.action-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            const row = this.closest('tr');
            const id = parseInt(row.dataset.invoiceId);
            const action = this.dataset.action;
            
            if (action === 'details') openInvoiceDetail(id);
            else if (action === 'pdf') generatePDF(id);
            else if (action === 'return') openReturnModal(id);
            else if (action === 'edit') editInvoice(id);
            else if (action === 'payment') openPaymentModal(id);
            else if (action === 'delete') deleteInvoice(id);
        });
    });

    updatePagination(totalItems, totalPages);
}

// ============================================
// تعیین وضعیت فاکتور
// ============================================
function getInvoiceStatus(invoice) {
    // اگر مرجوعی باشد
    if (invoice.is_returned) return 'مرجوعی';
    // اگر ابطال شده باشد
    if (invoice.is_cancelled) return 'ابطال شده';
    // بررسی پرداخت‌ها
    const paidAmount = invoice.paid_amount || 0;
    const totalAmount = invoice.total_price || 0;
    if (paidAmount === 0) return 'پرداخت نشده';
    if (paidAmount >= totalAmount) return 'تسویه کامل';
    return 'تسویه ناقص';
}

// ============================================
// به‌روزرسانی آمار
// ============================================
function updateStats() {
    const total = allInvoices.length;
    let paid = 0, partial = 0, unpaid = 0;
    
    allInvoices.forEach(inv => {
        const status = getInvoiceStatus(inv);
        if (status === 'تسویه کامل') paid++;
        else if (status === 'تسویه ناقص') partial++;
        else if (status === 'پرداخت نشده') unpaid++;
    });
    
    document.getElementById('statTotalInvoices').textContent = toPersianDigits(total);
    document.getElementById('statPaid').textContent = toPersianDigits(paid);
    document.getElementById('statPartial').textContent = toPersianDigits(partial);
    document.getElementById('statUnpaid').textContent = toPersianDigits(unpaid);
    document.getElementById('invoicesCount').textContent = toPersianDigits(total);
}

// ============================================
// صفحه‌بندی
// ============================================
function updatePagination(totalItems, totalPages) {
    const infoEl = document.getElementById('invoicesPaginationInfo');
    const buttonsEl = document.getElementById('invoicesPaginationButtons');
    if (!infoEl || !buttonsEl) return;

    const start = (currentPage - 1) * ITEMS_PER_PAGE + 1;
    const end = Math.min(currentPage * ITEMS_PER_PAGE, totalItems);

    if (totalItems === 0) {
        infoEl.textContent = 'هیچ فاکتوری ثبت نشده است';
    } else {
        infoEl.textContent = `نمایش ${toPersianDigits(start)} تا ${toPersianDigits(end)} از ${toPersianDigits(totalItems)} فاکتور`;
    }

    let buttons = '';
    buttons += `<button class="page-btn" onclick="window.goToInvoicePage(${currentPage - 1})" ${currentPage <= 1 ? 'disabled' : ''}><i class="fas fa-chevron-right"></i></button>`;

    const maxVisible = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxVisible / 2));
    let endPage = Math.min(totalPages, startPage + maxVisible - 1);
    if (endPage - startPage < maxVisible - 1) startPage = Math.max(1, endPage - maxVisible + 1);

    if (startPage > 1) {
        buttons += `<button class="page-btn" onclick="window.goToInvoicePage(1)">۱</button>`;
        if (startPage > 2) buttons += `<button class="page-btn" disabled>...</button>`;
    }

    for (let i = startPage; i <= endPage; i++) {
        buttons += `<button class="page-btn ${i === currentPage ? 'active' : ''}" onclick="window.goToInvoicePage(${i})">${toPersianDigits(i)}</button>`;
    }

    if (endPage < totalPages) {
        if (endPage < totalPages - 1) buttons += `<button class="page-btn" disabled>...</button>`;
        buttons += `<button class="page-btn" onclick="window.goToInvoicePage(${totalPages})">${toPersianDigits(totalPages)}</button>`;
    }

    buttons += `<button class="page-btn" onclick="window.goToInvoicePage(${currentPage + 1})" ${currentPage >= totalPages ? 'disabled' : ''}><i class="fas fa-chevron-left"></i></button>`;
    buttonsEl.innerHTML = buttons;
}

window.goToInvoicePage = function(page) {
    const totalPages = Math.ceil(allInvoices.length / ITEMS_PER_PAGE) || 1;
    if (page < 1 || page > totalPages) return;
    currentPage = page;
    renderInvoicesTable();
};

// ============================================
// فیلترها
// ============================================
function setupFilters() {
    initPersianDatepicker('#invoiceDateFrom');
    initPersianDatepicker('#invoiceDateTo');
    
    document.getElementById('searchInvoicesBtn')?.addEventListener('click', applyFilters);
    document.getElementById('resetInvoicesBtn')?.addEventListener('click', resetFilters);
    document.getElementById('exportInvoicesExcel')?.addEventListener('click', exportToExcel);
}

function applyFilters() {
    const search = document.getElementById('invoiceSearch').value.trim().toLowerCase();
    const status = document.getElementById('invoiceStatusFilter').value;
    const dateFrom = document.getElementById('invoiceDateFrom').value;
    const dateTo = document.getElementById('invoiceDateTo').value;

    let filtered = [...allInvoices];

    if (search) {
        filtered = filtered.filter(inv => 
            String(inv.invoice_number).includes(search) ||
            (inv.customer_name || '').toLowerCase().includes(search)
        );
    }

    if (status) {
        filtered = filtered.filter(inv => getInvoiceStatus(inv) === status);
    }

    if (dateFrom) {
        const fromNum = parseInt(dateFrom.replace(/\//g, ''));
        filtered = filtered.filter(inv => {
            if (!inv.date) return false;
            const invDate = parseInt(inv.date.replace(/\//g, ''));
            return invDate >= fromNum;
        });
    }

    if (dateTo) {
        const toNum = parseInt(dateTo.replace(/\//g, ''));
        filtered = filtered.filter(inv => {
            if (!inv.date) return false;
            const invDate = parseInt(inv.date.replace(/\//g, ''));
            return invDate <= toNum;
        });
    }

    allInvoices = filtered;
    currentPage = 1;
    renderInvoicesTable();
}

function resetFilters() {
    document.getElementById('invoiceSearch').value = '';
    document.getElementById('invoiceStatusFilter').value = '';
    document.getElementById('invoiceDateFrom').value = '';
    document.getElementById('invoiceDateTo').value = '';
    loadInvoicesData();
}

// ============================================
// خروجی اکسل
// ============================================
function exportToExcel() {
    if (allInvoices.length === 0) {
        toast.warning('هیچ داده‌ای برای خروجی وجود ندارد');
        return;
    }

    let csv = '\uFEFF';
    csv += 'شماره فاکتور,مشتری,تاریخ ثبت,مبلغ کل,وضعیت\n';
    allInvoices.forEach(inv => {
        const status = getInvoiceStatus(inv);
        csv += `"${inv.invoice_number}","${inv.customer_name || 'نامشخص'}","${inv.date || '-'}","${inv.total_price || 0}","${status}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `فاکتورها_${new Date().toLocaleDateString('fa-IR').replace(/\//g, '-')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('فایل با موفقیت دانلود شد');
}

// ============================================
// مودال‌ها
// ============================================
function setupModals() {
    // بستن مودال جزئیات
    document.getElementById('closeInvoiceDetail')?.addEventListener('click', () => {
        new Modal('invoiceDetailModal').close();
    });
    document.getElementById('closeInvoiceDetailBtn')?.addEventListener('click', () => {
        new Modal('invoiceDetailModal').close();
    });
    document.getElementById('invoiceDetailModal')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) new Modal('invoiceDetailModal').close();
    });

    // بستن مودال تسویه
    document.getElementById('closePaymentModal')?.addEventListener('click', () => {
        new Modal('paymentModal').close();
    });
    document.getElementById('cancelPaymentBtn')?.addEventListener('click', () => {
        new Modal('paymentModal').close();
    });
    document.getElementById('paymentModal')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) new Modal('paymentModal').close();
    });

    // بستن مودال مرجوعی
    document.getElementById('closeReturnModal')?.addEventListener('click', () => {
        new Modal('returnModal').close();
    });
    document.getElementById('cancelReturnBtn')?.addEventListener('click', () => {
        new Modal('returnModal').close();
    });
    document.getElementById('returnModal')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) new Modal('returnModal').close();
    });

    // ثبت پرداخت
    document.getElementById('savePaymentBtn')?.addEventListener('click', savePayment);
    document.getElementById('saveReturnBtn')?.addEventListener('click', saveReturn);
}

// ============================================
// جزئیات فاکتور
// ============================================
async function openInvoiceDetail(id) {
    try {
        const response = await fetch(`${API_BASE}/invoices/${id}`);
        if (!response.ok) throw new Error('خطا در دریافت فاکتور');
        const invoice = await response.json();

        const customerName = invoice.customer_name || 
                            (invoice.first_name || '') + ' ' + (invoice.last_name || '') || 
                            'نامشخص';

        document.getElementById('detailInvoiceNumber').textContent = `#${invoice.invoice_number}`;
        
        const status = getInvoiceStatus(invoice);
        const paidAmount = invoice.paid_amount || 0;
        
        // ✅ قیمت کل با تخفیف محصولات = مجموع final_price آیتم‌ها
        const totalAmount = invoice.items?.reduce((sum, item) => sum + (item.final_price || 0), 0) || 0;
        
        // ✅ محاسبه تخفیف کل (فقط تخفیفی که کاربر در بخش تخفیف کل وارد کرده)
        const itemsTotalDiscount = invoice.items?.reduce((sum, item) => sum + (item.discount_amount || 0), 0) || 0;
        const totalDiscount = Math.max(0, (invoice.total_discount || 0) - itemsTotalDiscount);
        
        // ✅ قیمت نهایی = از دیتابیس (که با تخفیف کل محاسبه شده)
        const finalTotal = invoice.total_price || Math.max(0, totalAmount - totalDiscount);
        
        const remaining = finalTotal - paidAmount;
        const paymentMethods = invoice.payment_methods ? JSON.parse(invoice.payment_methods) : [];

        // ساخت جدول آیتم‌ها
        let itemsHtml = '';
        if (invoice.items && invoice.items.length > 0) {
            invoice.items.forEach((item, index) => {
                itemsHtml += `
                    <tr>
                        <td style="text-align:center;padding:6px 8px;color:#6C7293;">${toPersianDigits(index + 1)}</td>
                        <td style="text-align:center;padding:6px 8px;color:#FFFFFF;font-weight:500;">${item.name}</td>
                        <td style="text-align:center;padding:6px 8px;color:#A0A5D0;">${toPersianDigits(item.qty)}</td>
                        <td style="text-align:center;padding:6px 8px;color:#4CAF50;">${toPersianDigits(formatNumber(item.price))}</td>
                        <td style="text-align:center;padding:6px 8px;color:#FF9800;">${toPersianDigits(item.discount)}%</td>
                        <td style="text-align:center;padding:6px 8px;color:#6366F1;font-weight:600;">${toPersianDigits(formatNumber(item.final_price))}</td>
                    </tr>
                `;
            });
        }

        // ساخت روش‌های تسویه
        let paymentHtml = '';
        if (paymentMethods.length > 0) {
            paymentHtml = paymentMethods.map(p => `
                <div style="display:inline-block;background:rgba(99,102,241,0.1);border:1px solid rgba(99,102,241,0.2);border-radius:6px;padding:4px 12px;margin:2px 4px;font-size:12px;color:#A0A5D0;">
                    ${p.method}: <span style="color:#FFFFFF;font-weight:600;">${toPersianDigits(formatNumber(p.amount))} تومان</span>
                </div>
            `).join('');
        }

        const dueDate = invoice.due_date || 'ثبت نشده';

        // ساخت بخش مرجوعی اگر فاکتور مرجوع شده باشد
        let returnHtml = '';
        if (invoice.is_returned) {
            const returnDate = invoice.return_date || 'نامشخص';
            const returnReason = invoice.return_reason || 'نامشخص';
            const returnNote = invoice.return_note || 'بدون توضیح';
            
            returnHtml = `
                <div style="margin-bottom:16px;background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.3);border-radius:10px;padding:14px 18px;">
                    <div style="display:flex;align-items:center;gap:8px;color:#EF4444;font-weight:600;font-size:14px;margin-bottom:8px;">
                        <i class="fas fa-undo"></i>
                        مرجوعی
                    </div>
                    <div style="display:grid;grid-template-columns:auto 1fr;gap:4px 16px;font-size:13px;">
                        <span style="color:#6C7293;">تاریخ مرجوعی:</span>
                        <span style="color:#A0A5D0;">${returnDate}</span>
                        <span style="color:#6C7293;">دلیل مرجوعی:</span>
                        <span style="color:#EF4444;font-weight:500;">${returnReason}</span>
                        ${returnNote !== 'بدون توضیح' ? `
                            <span style="color:#6C7293;">توضیحات:</span>
                            <span style="color:#A0A5D0;">${returnNote}</span>
                        ` : ''}
                    </div>
                </div>
            `;
        }

        document.getElementById('invoiceDetailContent').innerHTML = `
            <!-- هدر اطلاعات مشتری -->
            <div style="display:flex;align-items:center;gap:16px;padding:16px 20px;background:rgba(255,255,255,0.02);border-radius:12px;margin-bottom:20px;border:1px solid rgba(30,33,48,0.3);">
                <div style="width:56px;height:56px;border-radius:50%;background:linear-gradient(135deg,#6366F1,#4F46E5);display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;color:#FFFFFF;flex-shrink:0;">
                    ${customerName.charAt(0) || '?'}
                </div>
                <div style="flex:1;">
                    <div style="color:#FFFFFF;font-size:18px;font-weight:700;">${customerName}</div>
                    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:4px;">
                        <span style="color:#6C7293;font-size:13px;"><i class="fas fa-phone" style="margin-left:4px;"></i> ${invoice.shipping_phone || 'ثبت نشده'}</span>
                        <span style="color:#6C7293;font-size:13px;"><i class="fas fa-calendar-alt" style="margin-left:4px;"></i> ${invoice.date || '-'}</span>
                        <span style="color:#6C7293;font-size:13px;"><i class="fas fa-tag" style="margin-left:4px;"></i> ${invoice.type || 'فروش'}</span>
                        <span style="color:#6C7293;font-size:13px;"><i class="fas fa-clock" style="margin-left:4px;"></i> سررسید: ${dueDate}</span>
                    </div>
                </div>
                <div style="text-align:left;">
                    <div style="color:#6C7293;font-size:11px;text-align: center;">وضعیت</div>
                    <div style="margin-top:4px;">${getStatusBadgeInline(status)}</div>
                </div>
            </div>

            <!-- ✅ اطلاعات اصلی - باکس مبلغ کل اصلاح شده -->
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:20px;">
                <div style="background:rgba(255,255,255,0.02);border-radius:10px;padding:12px 16px;border:1px solid rgba(30,33,48,0.2);">
                    <div style="color:#6C7293;font-size:11px;">مبلغ کل</div>
                    <div style="color:#4CAF50;font-size:20px;font-weight:700;margin-top:4px;">
                        ${toPersianDigits(formatNumber(finalTotal))} تومان
                        ${totalDiscount > 0 ? `<span style="font-size:11px;color:#6C7293;display:block;font-weight:400;">(با اعمال تخفیف کل)</span>` : ''}
                    </div>
                </div>
                <div style="background:rgba(255,255,255,0.02);border-radius:10px;padding:12px 16px;border:1px solid rgba(30,33,48,0.2);">
                    <div style="color:#6C7293;font-size:11px;">پرداخت شده</div>
                    <div style="color:#6366F1;font-size:20px;font-weight:700;margin-top:4px;">
                        ${toPersianDigits(formatNumber(paidAmount))} تومان
                    </div>
                </div>
                <div style="background:rgba(255,255,255,0.02);border-radius:10px;padding:12px 16px;border:1px solid rgba(30,33,48,0.2);${remaining > 0 ? 'border-color:rgba(239,68,68,0.3);' : ''}">
                    <div style="color:#6C7293;font-size:11px;">باقی‌مانده</div>
                    <div style="color:${remaining > 0 ? '#F44336' : '#4CAF50'};font-size:20px;font-weight:700;margin-top:4px;">
                        ${remaining > 0 ? toPersianDigits(formatNumber(remaining)) : '۰'} تومان
                    </div>
                </div>
            </div>

            <!-- ✅ بخش مرجوعی -->
            ${returnHtml}

            <!-- روش‌های تسویه -->
            ${paymentHtml ? `
                <div style="margin-bottom:16px;">
                    <div style="color:#6C7293;font-size:13px;margin-bottom:8px;display:flex;align-items:center;gap:8px;">
                        <i class="fas fa-hand-holding-usd" style="color:#6366F1;"></i>
                        روش‌های تسویه
                    </div>
                    <div style="display:flex;flex-wrap:wrap;gap:4px;">
                        ${paymentHtml}
                    </div>
                </div>
            ` : ''}

            <!-- اطلاعات ارسال -->
            ${(invoice.shipping_address || invoice.shipping_city || invoice.shipping_province) ? `
                <div style="margin-bottom:16px;background:rgba(255,255,255,0.02);border-radius:10px;padding:12px 16px;border:1px solid rgba(30,33,48,0.2);">
                    <div style="color:#6C7293;font-size:13px;margin-bottom:6px;display:flex;align-items:center;gap:8px;">
                        <i class="fas fa-truck" style="color:#6366F1;"></i>
                        اطلاعات ارسال
                    </div>
                    <div style="display:grid;grid-template-columns:auto 1fr;gap:4px 16px;font-size:13px;">
                        ${invoice.shipping_province ? `<span style="color:#6C7293;">استان:</span><span style="color:#A0A5D0;">${invoice.shipping_province}</span>` : ''}
                        ${invoice.shipping_city ? `<span style="color:#6C7293;">شهر:</span><span style="color:#A0A5D0;">${invoice.shipping_city}</span>` : ''}
                        ${invoice.shipping_phone ? `<span style="color:#6C7293;">تلفن:</span><span style="color:#A0A5D0;">${invoice.shipping_phone}</span>` : ''}
                        ${invoice.shipping_address ? `<span style="color:#6C7293;">آدرس:</span><span style="color:#A0A5D0;">${invoice.shipping_address}</span>` : ''}
                    </div>
                </div>
            ` : ''}

            <!-- جدول کالاها -->
            <div style="margin-top:4px;">
                <div style="color:#6C7293;font-size:13px;margin-bottom:8px;display:flex;align-items:center;gap:8px;">
                    <i class="fas fa-boxes" style="color:#6366F1;"></i>
                    کالاها <span style="color:#4A4D6A;font-size:12px;">(${toPersianDigits(invoice.items?.length || 0)} مورد)</span>
                </div>
                <div style="overflow-x:auto;border-radius:10px;border:1px solid rgba(30,33,48,0.3);">
                    <table style="width:100%;border-collapse:collapse;font-size:13px;">
                        <thead>
                            <tr style="background:rgba(255,255,255,0.03);">
                                <th style="text-align:center;padding:8px 10px;color:#6C7293;font-weight:600;font-size:12px;">ردیف</th>
                                <th style="text-align:center;padding:8px 10px;color:#6C7293;font-weight:600;font-size:12px;">نام کالا</th>
                                <th style="text-align:center;padding:8px 10px;color:#6C7293;font-weight:600;font-size:12px;">تعداد</th>
                                <th style="text-align:center;padding:8px 10px;color:#6C7293;font-weight:600;font-size:12px;">قیمت واحد</th>
                                <th style="text-align:center;padding:8px 10px;color:#6C7293;font-weight:600;font-size:12px;">تخفیف</th>
                                <th style="text-align:center;padding:8px 10px;color:#6C7293;font-weight:600;font-size:12px;">جمع</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${itemsHtml || `
                                <tr>
                                    <td colspan="6" style="text-align:center;padding:20px;color:#6C7293;">
                                        <i class="fas fa-box-open" style="display:block;font-size:24px;margin-bottom:8px;color:#1E2130;"></i>
                                        هیچ کالایی ثبت نشده است
                                    </td>
                                </tr>
                            `}
                            <!-- ✅ ردیف تخفیف کل در پایین جدول -->
                            ${totalDiscount > 0 ? `
                                <tr style="background:rgba(239,68,68,0.05);">
                                    <td colspan="5" style="text-align:left;padding:8px 10px;color:#EF4444;font-weight:600;font-size:13px;">
                                        <i class="fas fa-percent" style="margin-left:6px;"></i> تخفیف کل
                                    </td>
                                    <td style="text-align:center;padding:8px 10px;color:#EF4444;font-weight:700;font-size:14px;">
                                        -${toPersianDigits(formatNumber(totalDiscount))} تومان
                                    </td>
                                </tr>
                            ` : ''}
                            <!-- ✅ ردیف قابل پرداخت نهایی -->
                            <tr style="background:rgba(99,102,241,0.08);">
                                <td colspan="5" style="text-align:left;padding:8px 10px;color:#6366F1;font-weight:700;font-size:15px;">
                                    <i class="fas fa-money-bill-wave" style="margin-left:6px;"></i> قابل پرداخت نهایی
                                </td>
                                <td style="text-align:center;padding:8px 10px;color:#6366F1;font-weight:700;font-size:16px;">
                                    ${toPersianDigits(formatNumber(finalTotal))} تومان
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        new Modal('invoiceDetailModal').open();

        document.getElementById('printInvoiceFromDetail')?.addEventListener('click', () => {
            generatePDF(invoice.id);
        });

    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا در دریافت اطلاعات فاکتور');
    }
}

function getStatusBadgeInline(status) {
    const map = {
        'پرداخت نشده': 'unpaid',
        'تسویه ناقص': 'partial',
        'تسویه کامل': 'paid',
        'مرجوعی': 'returned',
        'ابطال شده': 'cancelled'
    };
    const cls = map[status] || 'unpaid';
    const labels = {
        'پرداخت نشده': '🔴 پرداخت نشده',
        'تسویه ناقص': '🟠 تسویه ناقص',
        'تسویه کامل': '🟢 تسویه کامل',
        'مرجوعی': '⚪ مرجوعی',
        'ابطال شده': '⚫ ابطال شده'
    };
    return `<span class="status-badge-invoice ${cls}" style="font-size:14px;padding:6px 16px;">${labels[status] || status}</span>`;
}

// ============================================
// مودال تسویه
// ============================================
let currentPaymentInvoiceId = null;

function openPaymentModal(id) {
    currentPaymentInvoiceId = id;
    const invoice = allInvoices.find(inv => inv.id === id);
    if (!invoice) {
        toast.error('فاکتور یافت نشد');
        return;
    }

    document.getElementById('paymentInvoiceNumber').textContent = `#${invoice.invoice_number}`;
    const paidAmount = invoice.paid_amount || 0;
    const remaining = (invoice.total_price || 0) - paidAmount;
    document.getElementById('paymentRemaining').textContent = `${toPersianDigits(formatNumber(remaining))} تومان`;
    document.getElementById('paymentAmount').value = '';
    document.getElementById('paymentMethod').value = 'نقد';
    document.getElementById('paymentNote').value = '';

    new Modal('paymentModal').open();
}

async function savePayment() {
    const amount = document.getElementById('paymentAmount').value.trim();
    const method = document.getElementById('paymentMethod').value;
    const note = document.getElementById('paymentNote').value.trim();

    if (!amount) {
        toast.warning('مبلغ پرداختی را وارد کنید');
        return;
    }

    const amountNum = parseInt(toEnglishDigits(amount));
    if (isNaN(amountNum) || amountNum <= 0) {
        toast.warning('مبلغ نامعتبر است');
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/invoices/${currentPaymentInvoiceId}/payment`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount: amountNum, method, note })
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در ثبت پرداخت');
        }

        toast.success('پرداخت با موفقیت ثبت شد');
        new Modal('paymentModal').close();
        await loadInvoicesData();

    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا: ' + error.message);
    }
}

// ============================================
// مودال مرجوعی
// ============================================
let currentReturnInvoiceId = null;

function openReturnModal(id) {
    currentReturnInvoiceId = id;
    const invoice = allInvoices.find(inv => inv.id === id);
    if (!invoice) {
        toast.error('فاکتور یافت نشد');
        return;
    }

    document.getElementById('returnInvoiceNumber').textContent = `#${invoice.invoice_number}`;
    document.getElementById('returnReason').value = '';
    document.getElementById('returnNote').value = '';

    new Modal('returnModal').open();
}

async function saveReturn() {
    const reason = document.getElementById('returnReason').value;
    const note = document.getElementById('returnNote').value.trim();

    if (!reason) {
        toast.warning('لطفاً دلیل مرجوعی را انتخاب کنید');
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/invoices/${currentReturnInvoiceId}/return`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason, note })
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در ثبت مرجوعی');
        }

        toast.success('مرجوعی با موفقیت ثبت شد');
        new Modal('returnModal').close();
        await loadInvoicesData();

    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا: ' + error.message);
    }
}

// ============================================
// توابع کمکی
// ============================================
function toPersianDigits(num) {
    if (num === undefined || num === null) return '';
    return num.toString().replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);
}

function toEnglishDigits(str) {
    if (!str) return '';
    return str.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
}

function formatNumber(num) {
    if (num === undefined || num === null) return '۰';
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

async function generatePDF(id) {
    try {
        toast.info('در حال آماده‌سازی PDF...');
        
        const response = await fetch(`${API_BASE}/invoices/${id}`);
        if (!response.ok) throw new Error('خطا در دریافت فاکتور');
        const invoice = await response.json();
        
        // ✅ محاسبه صحیح
        const totalAmount = invoice.items?.reduce((sum, item) => sum + (item.final_price || 0), 0) || 0;
        
        // ✅ تخفیف کل (فقط تخفیف کل، نه مجموع تخفیف محصولات)
        const itemsTotalDiscount = invoice.items?.reduce((sum, item) => sum + (item.discount_amount || 0), 0) || 0;
        const totalDiscount = Math.max(0, (invoice.total_discount || 0) - itemsTotalDiscount);
        
        // ✅ قیمت نهایی = از دیتابیس
        const finalTotal = invoice.total_price || Math.max(0, totalAmount - totalDiscount);
        
        const customerName = invoice.customer_name || 
                            (invoice.first_name || '') + ' ' + (invoice.last_name || '') || 
                            'نامشخص';
        
        const status = getInvoiceStatus(invoice);
        const paidAmount = invoice.paid_amount || 0;
        const remaining = finalTotal - paidAmount;
        
        // ساخت HTML برای PDF
        const printContent = `
        <!DOCTYPE html>
        <html dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>فاکتور ${invoice.invoice_number}</title>
            <style>
                @import url('https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700&display=swap');
                * { font-family: 'Vazirmatn', sans-serif; margin: 0; padding: 0; box-sizing: border-box; }
                body { 
                    background: #fff; 
                    padding: 40px; 
                    color: #1a1a2e;
                    direction: rtl;
                    max-width: 800px;
                }
                .invoice-header {
                    text-align: center;
                    border-bottom: 3px solid #6366F1;
                    padding-bottom: 20px;
                    margin-bottom: 25px;
                }
                .invoice-header h1 {
                    color: #6366F1;
                    font-size: 24px;
                    margin-bottom: 5px;
                }
                .invoice-header .invoice-number {
                    color: #6C7293;
                    font-size: 14px;
                }
                .invoice-info {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 12px;
                    background: #f8f9fc;
                    padding: 16px 20px;
                    border-radius: 10px;
                    margin-bottom: 20px;
                }
                .invoice-info .label {
                    color: #6C7293;
                    font-size: 12px;
                }
                .invoice-info .value {
                    color: #1a1a2e;
                    font-weight: 600;
                    font-size: 14px;
                }
                .status-badge {
                    display: inline-block;
                    padding: 4px 14px;
                    border-radius: 20px;
                    font-size: 12px;
                    font-weight: 600;
                }
                .status-badge.unpaid { background: #fde8e8; color: #ef4444; }
                .status-badge.partial { background: #fef3c7; color: #f59e0b; }
                .status-badge.paid { background: #d1fae5; color: #10b981; }
                .status-badge.returned { background: #e5e7eb; color: #6b7280; }
                .status-badge.cancelled { background: #f3f4f6; color: #9ca3af; }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    margin: 16px 0;
                }
                th {
                    background: #6366F1;
                    color: #fff;
                    padding: 10px 14px;
                    text-align: center;
                    font-size: 13px;
                }
                td {
                    padding: 8px 14px;
                    border-bottom: 1px solid #e5e7eb;
                    text-align: center;
                    font-size: 13px;
                }
                .total-row {
                    background: #f8f9fc;
                    font-weight: 700;
                }
                .total-row td {
                    border-top: 2px solid #6366F1;
                    padding: 12px 14px;
                }
                .discount-row {
                    background: #fef2f2;
                }
                .discount-row td {
                    color: #ef4444;
                    font-weight: 600;
                }
                .final-row {
                    background: #f0fdf4;
                }
                .final-row td {
                    color: #10b981;
                    font-weight: 700;
                    font-size: 16px;
                    border-top: 2px solid #10b981;
                }
                .summary-grid {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 12px;
                    margin: 20px 0;
                }
                .summary-item {
                    background: #f8f9fc;
                    padding: 12px 16px;
                    border-radius: 8px;
                    text-align: center;
                }
                .summary-item .label {
                    color: #6C7293;
                    font-size: 11px;
                    display: block;
                }
                .summary-item .value {
                    color: #1a1a2e;
                    font-size: 16px;
                    font-weight: 700;
                }
                .summary-item .value.green { color: #10b981; }
                .summary-item .value.blue { color: #6366F1; }
                .summary-item .value.red { color: #ef4444; }
                .summary-item .value.orange { color: #f59e0b; }
                .payment-methods {
                    margin: 16px 0;
                    padding: 12px 16px;
                    background: #f8f9fc;
                    border-radius: 8px;
                }
                .payment-methods .pm-label {
                    color: #6C7293;
                    font-size: 12px;
                    display: block;
                    margin-bottom: 4px;
                }
                .payment-methods .pm-item {
                    display: inline-block;
                    background: #e5e7eb;
                    padding: 2px 12px;
                    border-radius: 12px;
                    font-size: 12px;
                    margin: 2px 4px;
                }
                .footer {
                    text-align: center;
                    margin-top: 30px;
                    padding-top: 20px;
                    border-top: 1px solid #e5e7eb;
                    color: #9ca3af;
                    font-size: 12px;
                }
                .return-info {
                    background: #fef2f2;
                    border: 1px solid #fecaca;
                    border-radius: 8px;
                    padding: 12px 16px;
                    margin: 16px 0;
                }
                .return-info .return-title {
                    color: #ef4444;
                    font-weight: 600;
                    font-size: 14px;
                }
                .return-info .return-detail {
                    color: #6C7293;
                    font-size: 12px;
                    margin-top: 4px;
                }
                @media print {
                    body { padding: 20px; }
                    .no-print { display: none; }
                }
            </style>
        </head>
        <body>
            <div id="pdfContent">
                <!-- هدر -->
                <div class="invoice-header">
                    <h1>فاکتور فروش</h1>
                    <div class="invoice-number">شماره: ${invoice.invoice_number}</div>
                </div>
                
                <!-- اطلاعات اصلی -->
                <div class="invoice-info">
                    <div>
                        <div class="label">طرف حساب</div>
                        <div class="value">${customerName}</div>
                    </div>
                    <div>
                        <div class="label">تاریخ</div>
                        <div class="value">${invoice.date || '-'}</div>
                    </div>
                    <div>
                        <div class="label">ویزیتور</div>
                        <div class="value">${invoice.visitor || '-'}</div>
                    </div>
                    <div>
                        <div class="label">نوع فاکتور</div>
                        <div class="value">${invoice.type || 'فروش'}</div>
                    </div>
                    <div>
                        <div class="label">تاریخ سررسید</div>
                        <div class="value">${invoice.due_date || 'ثبت نشده'}</div>
                    </div>
                    <div>
                        <div class="label">وضعیت</div>
                        <div class="value"><span class="status-badge ${status === 'پرداخت نشده' ? 'unpaid' : status === 'تسویه ناقص' ? 'partial' : status === 'تسویه کامل' ? 'paid' : status === 'مرجوعی' ? 'returned' : 'cancelled'}">${status}</span></div>
                    </div>
                </div>
                
                <!-- جمع‌بندی -->
                <div class="summary-grid">
                    <div class="summary-item">
                        <span class="label">مبلغ کل</span>
                        <span class="value green">${totalAmount.toLocaleString()} تومان</span>
                    </div>
                    <div class="summary-item">
                        <span class="label">تخفیف کل</span>
                        <span class="value orange">${totalDiscount.toLocaleString()} تومان</span>
                    </div>
                    <div class="summary-item">
                        <span class="label">پرداخت شده</span>
                        <span class="value blue">${paidAmount.toLocaleString()} تومان</span>
                    </div>
                    <div class="summary-item">
                        <span class="label">باقی‌مانده</span>
                        <span class="value ${remaining > 0 ? 'red' : 'green'}">${remaining.toLocaleString()} تومان</span>
                    </div>
                </div>
                
                <!-- اطلاعات مرجوعی -->
                ${invoice.is_returned ? `
                <div class="return-info">
                    <div class="return-title">🔄 مرجوعی</div>
                    <div class="return-detail">
                        <strong>دلیل:</strong> ${invoice.return_reason || 'نامشخص'}<br>
                        <strong>تاریخ:</strong> ${invoice.return_date || 'نامشخص'}<br>
                        ${invoice.return_note ? `<strong>توضیحات:</strong> ${invoice.return_note}` : ''}
                    </div>
                </div>
                ` : ''}
                
                <!-- روش‌های تسویه -->
                ${invoice.payment_methods ? `
                <div class="payment-methods">
                    <span class="pm-label">روش‌های تسویه</span>
                    ${(() => {
                        try {
                            const methods = typeof invoice.payment_methods === 'string' ? JSON.parse(invoice.payment_methods) : invoice.payment_methods;
                            return methods.map(m => `<span class="pm-item">${m.method}: ${m.amount.toLocaleString()} تومان</span>`).join('');
                        } catch(e) { return ''; }
                    })()}
                </div>
                ` : ''}
                
                <!-- جدول کالاها -->
                <table>
                    <thead>
                        <tr>
                            <th>ردیف</th>
                            <th>نام کالا</th>
                            <th>تعداد</th>
                            <th>قیمت واحد</th>
                            <th>تخفیف</th>
                            <th>جمع</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${invoice.items && invoice.items.length > 0 ? 
                            invoice.items.map((item, index) => `
                            <tr>
                                <td>${index + 1}</td>
                                <td>${item.name}</td>
                                <td>${item.qty}</td>
                                <td>${item.price.toLocaleString()}</td>
                                <td>${item.discount || 0}%</td>
                                <td>${(item.final_price || 0).toLocaleString()}</td>
                            </tr>
                            `).join('') :
                            `<tr><td colspan="6" style="text-align:center;color:#6C7293;">هیچ کالایی ثبت نشده است</td></tr>`
                        }
                        <!-- ✅ ردیف تخفیف کل -->
                        ${totalDiscount > 0 ? `
                        <tr class="discount-row">
                            <td colspan="5" style="text-align:left;">تخفیف کل</td>
                            <td>-${totalDiscount.toLocaleString()} تومان</td>
                        </tr>
                        ` : ''}
                        <!-- ✅ ردیف قابل پرداخت نهایی -->
                        <tr class="final-row">
                            <td colspan="5" style="text-align:left;">قابل پرداخت نهایی</td>
                            <td>${finalTotal.toLocaleString()} تومان</td>
                        </tr>
                    </tbody>
                </table>
                
                <!-- اطلاعات ارسال -->
                ${(invoice.shipping_address || invoice.shipping_city || invoice.shipping_province) ? `
                <div style="margin-top:16px;padding:12px 16px;background:#f8f9fc;border-radius:8px;">
                    <div style="color:#6C7293;font-size:12px;margin-bottom:4px;">اطلاعات ارسال</div>
                    <div style="font-size:13px;">
                        ${invoice.shipping_province ? `استان: ${invoice.shipping_province} | ` : ''}
                        ${invoice.shipping_city ? `شهر: ${invoice.shipping_city} | ` : ''}
                        ${invoice.shipping_phone ? `تلفن: ${invoice.shipping_phone} | ` : ''}
                        ${invoice.shipping_address ? `آدرس: ${invoice.shipping_address}` : ''}
                    </div>
                </div>
                ` : ''}
                
                <!-- فوتر -->
                <div class="footer">
                    این فاکتور به صورت الکترونیکی صادر شده است
                </div>
            </div>
        </body>
        </html>
        `;
        
        // ایجاد پنجره برای پرینت/PDF
        const printWindow = window.open('', '_blank', 'width=800,height=600');
        printWindow.document.write(printContent);
        printWindow.document.close();
        
        // منتظر بمان تا محتوا بارگذاری شود
        await new Promise(resolve => setTimeout(resolve, 500));
        
        try {
            const element = printWindow.document.getElementById('pdfContent');
            
            if (typeof html2canvas === 'undefined') {
                printWindow.print();
                toast.success('PDF با موفقیت تولید شد');
                return;
            }
            
            const canvas = await html2canvas(element, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff',
                logging: false,
                width: 800,
                height: element.scrollHeight
            });
            
            const imgData = canvas.toDataURL('image/png');
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF('p', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
            
            let heightLeft = pdfHeight;
            let position = 0;
            const pageHeight = pdf.internal.pageSize.getHeight();
            
            pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
            heightLeft -= pageHeight;
            
            while (heightLeft > 0) {
                position = heightLeft - pdfHeight;
                pdf.addPage();
                pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
                heightLeft -= pageHeight;
            }
            
            pdf.save(`فاکتور_${invoice.invoice_number}.pdf`);
            toast.success('PDF با موفقیت دانلود شد');
            printWindow.close();
            
        } catch (error) {
            console.error('❌ خطا در تولید PDF:', error);
            printWindow.print();
            toast.success('PDF با موفقیت تولید شد');
        }
        
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا در تولید PDF: ' + error.message);
    }
}

async function editInvoice(id) {
    try {
        // دریافت اطلاعات کامل فاکتور
        const response = await fetch(`${API_BASE}/invoices/${id}`);
        if (!response.ok) throw new Error('خطا در دریافت فاکتور');
        const invoice = await response.json();
        
        // تغییر مسیر به صفحه فاکتور فروش
        const menuItem = document.querySelector('[data-page="invoice-new"]');
        if (menuItem) {
            menuItem.click();
        }
        
        // بعد از بارگذاری صفحه، اطلاعات را پر می‌کنیم
        // با استفاده از یک تایمر برای اطمینان از بارگذاری کامل صفحه
        let attempts = 0;
        const maxAttempts = 20; // حداکثر 2 ثانیه (هر 100ms)
        
        const waitForModule = setInterval(() => {
            attempts++;
            
            // بررسی اینکه آیا ماژول و توابع آن در دسترس هستند
            if (typeof window.fillInvoiceForm === 'function') {
                clearInterval(waitForModule);
                window.fillInvoiceForm(invoice);
            } else if (attempts >= maxAttempts) {
                clearInterval(waitForModule);
                toast.error('صفحه فاکتور بارگذاری نشد. لطفاً مجدداً تلاش کنید.');
            }
        }, 100);
        
        toast.info('در حال بارگذاری فاکتور برای ویرایش...');
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا در دریافت اطلاعات فاکتور');
    }
}

async function deleteInvoice(id) {
    const invoice = allInvoices.find(inv => inv.id === id);
    if (!invoice) {
        toast.error('فاکتور یافت نشد');
        return;
    }
    
    const status = getInvoiceStatus(invoice);
    if (status !== 'پرداخت نشده' && status !== 'تسویه ناقص') {
        toast.warning('فقط فاکتورهای پرداخت نشده یا تسویه ناقص قابل حذف هستند');
        return;
    }
    
    if (!confirm(`⚠️ آیا از حذف فاکتور شماره ${invoice.invoice_number} مطمئن هستید؟`)) {
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/invoices/${id}`, {
            method: 'DELETE'
        });
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'خطا در حذف فاکتور');
        }
        
        toast.success(`فاکتور شماره ${invoice.invoice_number} با موفقیت حذف شد`);
        await loadInvoicesData();  // بارگذاری مجدد
        
        // ✅ اگر صفحه فاکتور جدید باز است، شماره را بروز کن
        if (document.getElementById('invoiceNumber')) {
            // ایمپورت پویا برای جلوگیری از وابستگی دایره‌ای
            const { generateInvoiceNumber } = await import('../pages/6.invoice-new.js');
            if (typeof generateInvoiceNumber === 'function') {
                await generateInvoiceNumber();
            }
        }
        
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا: ' + error.message);
    }
}

window.openInvoiceDetail = openInvoiceDetail;