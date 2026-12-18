// pages/6.invoice-new.js
'use strict';

import { getCustomers, getCustomerById } from '../js/api.js';
import { toast, Modal, setupAllDatepickers, initPersianDatepicker } from '../js/components.js';
import { provinces, citiesByProvince } from '../js/iran-cities.js';

// ============================================
// وضعیت فاکتور
// ============================================
let invoiceItems = [];
let invoiceNumberCounter = 1;
let currentCustomerId = null;
let editingInvoiceId = null;
let invoiceTotalDiscount = 0;

// ============================================
// تابع اصلی بارگذاری صفحه
// ============================================
export async function loadInvoiceNew(container) {
    // ✅ ریست کامل وضعیت فاکتور هنگام بارگذاری صفحه
    invoiceItems = [];
    invoiceItems.length = 0;
    invoiceTotalDiscount = 0;
    window.editingInvoiceId = null;
    window.invoiceItems = invoiceItems;
    
    await loadCustomersList();
    loadProvinces();
    await generateInvoiceNumber();
    setupDatepicker();
    setupEventListeners();
    updateSummary();
    
    // ✅ اطمینان از خالی بودن جدول
    renderItems();
}

// ============================================
// بارگذاری لیست مشتریان
// ============================================
async function loadCustomersList() {
    try {
        const result = await getCustomers(1, 999);
        const customers = result.data || [];
        const select = document.getElementById('invoiceCustomer');
        if (!select) return;
        
        select.innerHTML = '<option value="">انتخاب مشتری...</option>';
        customers.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = `${c.first_name} ${c.last_name} - ${c.phone}`;
            select.appendChild(opt);
        });
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا در دریافت لیست مشتریان');
    }
}

// ============================================
// بارگذاری استان‌ها
// ============================================
function loadProvinces() {
    const select = document.getElementById('invoiceShippingProvince');
    if (!select) return;
    
    select.innerHTML = '<option value="">انتخاب استان...</option>';
    provinces.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p;
        opt.textContent = p;
        select.appendChild(opt);
    });
}

// ============================================
// تبدیل تاریخ میلادی به شمسی
// ============================================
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

// ============================================
// تنظیم دیت‌پیکر
// ============================================
function setupDatepicker() {
    const dateInput = document.getElementById('invoiceDate');
    if (dateInput) {
        const today = getTodayJalali();
        dateInput.value = today;
        initPersianDatepicker('#invoiceDate');
    }
    
    // ✅ دیت‌پیکر برای تاریخ سررسید
    const dueDateInput = document.getElementById('invoiceDueDate');
    if (dueDateInput) {
        initPersianDatepicker('#invoiceDueDate');
    }
}

function getTodayJalali() {
    const now = new Date();
    const j = gregorianToJalali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    return `${j.year}/${String(j.month).padStart(2, '0')}/${String(j.day).padStart(2, '0')}`;
}

function toPersianDigits(num) {
    if (num === undefined || num === null) return '';
    return num.toString().replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);
}

function toEnglishDigits(str) {
    if (!str) return '';
    return str.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
}

// ============================================
// فرمت عدد با کاما
// ============================================
function formatNumber(num) {
    if (num === undefined || num === null) return '۰';
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// ============================================
// رویدادهای صفحه
// ============================================
function setupEventListeners() {
    // افزودن کالا
    document.getElementById('addItemBtn')?.addEventListener('click', addItem);
    
    // Enter در فیلدهای کالا
    document.querySelectorAll('#itemName, #itemQty, #itemPrice, #itemDiscount').forEach(input => {
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') addItem();
        });
    });
    
    // تغییر استان ارسال - به‌روزرسانی شهرها
    document.getElementById('invoiceShippingProvince')?.addEventListener('change', function() {
        updateCities(this.value);
    });
    
    // انتخاب مشتری - پر کردن اطلاعات ارسال
    document.getElementById('invoiceCustomer')?.addEventListener('change', async function() {
        const id = parseInt(this.value);
        if (id) {
            currentCustomerId = id;
            await fillShippingInfo(id);
        } else {
            currentCustomerId = null;
        }
    });
    
    // دکمه ذخیره
    document.getElementById('saveInvoiceBtn')?.addEventListener('click', saveInvoice);
    
    // دکمه فاکتور جدید
    document.getElementById('newInvoiceBtn')?.addEventListener('click', async function() {
        if (window.editingInvoiceId) {
            if (!confirm('در حال ویرایش فاکتور هستید. آیا از خروج بدون ذخیره مطمئن هستید؟')) {
                return;
            }
        }
        await resetInvoice();
    });
    
    // دکمه چاپ
    document.getElementById('printInvoiceBtn')?.addEventListener('click', printInvoice);
    
    // دکمه SMS
    document.getElementById('smsInvoiceBtn')?.addEventListener('click', sendSms);
    
    // ✅ رویداد تغییر تخفیف کل
    document.getElementById('invoiceTotalDiscount')?.addEventListener('input', function() {
        // فقط اعداد مجاز هستند
        const value = toEnglishDigits(this.value);
        if (value && !/^\d*$/.test(value)) {
            this.value = toPersianDigits(value.replace(/[^0-9]/g, ''));
        }
        updateSummary();
    });
    
    // ✅ رویداد blur برای فرمت‌بندی تخفیف
    document.getElementById('invoiceTotalDiscount')?.addEventListener('blur', function() {
        const value = parseInt(toEnglishDigits(this.value)) || 0;
        if (value > 0) {
            this.value = toPersianDigits(formatNumber(value));
        } else {
            this.value = '۰';
        }
        updateSummary();
    });
    
    // ✅ رویداد focus برای نمایش عدد خام
    document.getElementById('invoiceTotalDiscount')?.addEventListener('focus', function() {
        const value = parseInt(toEnglishDigits(this.value)) || 0;
        if (value > 0) {
            this.value = toPersianDigits(value);
        } else {
            this.value = '۰';
        }
    });
}


// ============================================
// به‌روزرسانی شهرها بر اساس استان
// ============================================
function updateCities(province) {
    const select = document.getElementById('invoiceShippingCity');
    if (!select) return;
    
    select.innerHTML = '<option value="">انتخاب شهر...</option>';
    if (province && citiesByProvince[province]) {
        citiesByProvince[province].forEach(c => {
            const opt = document.createElement('option');
            opt.value = c;
            opt.textContent = c;
            select.appendChild(opt);
        });
    }
}

// ============================================
// پر کردن اطلاعات ارسال از مشتری
// ============================================
async function fillShippingInfo(customerId) {
    try {
        const customer = await getCustomerById(customerId);
        if (!customer) return;
        
        if (customer.province) {
            document.getElementById('invoiceShippingProvince').value = customer.province;
            updateCities(customer.province);
            setTimeout(() => {
                document.getElementById('invoiceShippingCity').value = customer.city || '';
            }, 100);
        }
        if (customer.phone) {
            document.getElementById('invoiceShippingPhone').value = customer.phone;
        }
        if (customer.address) {
            document.getElementById('invoiceShippingAddress').value = customer.address;
        }
    } catch (error) {
        console.error('❌ خطا:', error);
    }
}

// ============================================
// افزودن کالا
// ============================================
function addItem() {
    const name = document.getElementById('itemName').value.trim();
    const qty = parseInt(toEnglishDigits(document.getElementById('itemQty').value)) || 1;
    const price = parseInt(toEnglishDigits(document.getElementById('itemPrice').value)) || 0;
    const discount = parseInt(toEnglishDigits(document.getElementById('itemDiscount').value)) || 0;
    
    if (!name) {
        toast.warning('نام کالا را وارد کنید');
        document.getElementById('itemName').focus();
        return;
    }
    
    if (qty < 1) {
        toast.warning('تعداد باید حداقل ۱ باشد');
        return;
    }
    
    if (price < 0) {
        toast.warning('قیمت نمی‌تواند منفی باشد');
        return;
    }
    
    const total = qty * price;  // ✅ قیمت کل بدون تخفیف
    const discountAmount = Math.round(total * (discount / 100));
    const finalPrice = total - discountAmount;  // ✅ قیمت نهایی با تخفیف
    
    invoiceItems.push({
        name,
        qty,
        price,
        discount,
        total,           // ✅ قیمت کل بدون تخفیف
        discountAmount,
        finalPrice       // ✅ قیمت نهایی با تخفیف
    });
    
    document.getElementById('itemName').value = '';
    document.getElementById('itemQty').value = '1';
    document.getElementById('itemPrice').value = '0';
    document.getElementById('itemDiscount').value = '0';
    document.getElementById('itemName').focus();
    
    renderItems();
    updateSummary();
    toast.success('کالا اضافه شد');
}

// ============================================
// رندر جدول کالاها
// ============================================
function renderItems() {
    const tbody = document.getElementById('invoiceItemsBody');
    if (!tbody) return;
    
    if (invoiceItems.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center;padding:30px;color:#6C7293;">
                    <i class="fas fa-box-open" style="font-size:28px;display:block;margin-bottom:10px;color:#1E2130;"></i>
                    هیچ کالایی افزوده نشده است
                </td>
            </tr>
        `;
        return;
    }
    
    let html = '';
    invoiceItems.forEach((item, index) => {
        html += `
            <tr>
                <td class="item-row-index">${toPersianDigits(index + 1)}</td>
                <td class="item-row-name">${item.name}</td>
                <td>${toPersianDigits(item.qty)}</td>
                <td class="item-row-price">${toPersianDigits(formatNumber(item.price))}</td>
                <td>${toPersianDigits(item.discount)}%</td>
                <td class="item-row-total">${toPersianDigits(formatNumber(item.finalPrice))}</td>
                <td>
                    <button class="btn-remove-item" data-index="${index}" title="حذف">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
    
    tbody.querySelectorAll('.btn-remove-item').forEach(btn => {
        btn.addEventListener('click', function() {
            const index = parseInt(this.dataset.index);
            invoiceItems.splice(index, 1);
            renderItems();
            updateSummary();
            toast.info('کالا حذف شد');
        });
    });
}

// ============================================
// به‌روزرسانی جمع‌بندی
// ============================================
function updateSummary() {
    const totalQty = invoiceItems.reduce((sum, item) => sum + item.qty, 0);
    const totalDiscount = invoiceItems.reduce((sum, item) => sum + item.discountAmount, 0);
    
    // قیمت کل بدون تخفیف (مجموع قیمت‌های اصلی)
    const totalPriceWithoutDiscount = invoiceItems.reduce((sum, item) => sum + item.total, 0);
    
    // قیمت نهایی با تخفیف محصولات
    const totalFinalPrice = invoiceItems.reduce((sum, item) => sum + item.finalPrice, 0);
    
    // ✅ دریافت تخفیف کل
    const discountInput = document.getElementById('invoiceTotalDiscount');
    let discountValue = discountInput?.value || '0';
    discountValue = toEnglishDigits(discountValue);
    discountValue = discountValue.replace(/,/g, '');
    invoiceTotalDiscount = parseInt(discountValue) || 0;
    
    // محاسبه قیمت نهایی با تخفیف کل
    const finalTotal = Math.max(0, totalFinalPrice - invoiceTotalDiscount);
    
    // به‌روزرسانی المان‌ها
    document.getElementById('summaryTotalItems').textContent = toPersianDigits(totalQty);
    document.getElementById('summaryTotalDiscount').textContent = `${toPersianDigits(formatNumber(totalDiscount))} تومان`;
    
    // جمع کل = قیمت بدون تخفیف
    document.getElementById('summaryTotalPrice').textContent = `${toPersianDigits(formatNumber(totalPriceWithoutDiscount))} تومان`;
    
    // قابل پرداخت = قیمت نهایی با تخفیف محصولات
    document.getElementById('summaryGrandTotal').textContent = `${toPersianDigits(formatNumber(totalFinalPrice))} تومان`;
    
    // به‌روزرسانی فیلدهای تخفیف کل
    const afterDiscountEl = document.getElementById('invoiceAfterDiscount');
    const finalTotalEl = document.getElementById('invoiceFinalTotal');
    
    if (afterDiscountEl) {
        afterDiscountEl.value = `${toPersianDigits(formatNumber(totalFinalPrice))} تومان`;
    }
    if (finalTotalEl) {
        finalTotalEl.value = `${toPersianDigits(formatNumber(finalTotal))} تومان`;
        if (invoiceTotalDiscount > 0) {
            finalTotalEl.style.color = '#10b981';
        } else {
            finalTotalEl.style.color = '#6366F1';
        }
    }
}

// ============================================
// دریافت روش‌های تسویه انتخاب شده
// ============================================
function getSelectedPayments() {
    const checkboxes = document.querySelectorAll('.payment-checkbox:checked');
    const payments = [];
    checkboxes.forEach(cb => {
        const method = cb.dataset.method;
        const amountInput = document.querySelector(`.payment-amount[data-method="${method}"]`);
        const amount = parseInt(toEnglishDigits(amountInput?.value || '0')) || 0;
        payments.push({ method, amount });
    });
    return payments;
}

// ============================================
// ✅ تابع اصلی دریافت شماره فاکتور - اصلاح شده نهایی
// ============================================
async function generateInvoiceNumber() {
    try {
        console.log('🔄 در حال دریافت آخرین شماره فاکتور...');
        const response = await fetch('/api/invoices/last-number');
        if (response.ok) {
            const data = await response.json();
            // ✅ بزرگترین شماره موجود را بگیر و ۱ به آن اضافه کن
            invoiceNumberCounter = data.last_number + 1;
            console.log(`✅ شماره جدید: ${invoiceNumberCounter} (آخرین شماره: ${data.last_number})`);
        } else {
            invoiceNumberCounter = 1;
            console.warn('⚠️ خطا در دریافت آخرین شماره، از ۱ شروع می‌شود');
        }
    } catch (error) {
        console.error('❌ خطا در دریافت آخرین شماره فاکتور:', error);
        invoiceNumberCounter = 1;
    }
    
    // نمایش در فیلد
    const invoiceNumberInput = document.getElementById('invoiceNumber');
    if (invoiceNumberInput) {
        invoiceNumberInput.value = String(invoiceNumberCounter);
    }
    return invoiceNumberCounter;
}

// ============================================
// ✅ ذخیره فاکتور - اصلاح شده نهایی
// ============================================
async function saveInvoice() {
    // اعتبارسنجی
    const customerId = document.getElementById('invoiceCustomer').value;
    const date = document.getElementById('invoiceDate').value.trim();
    const dueDate = document.getElementById('invoiceDueDate').value.trim();
    const invoiceType = document.getElementById('invoiceType').value;
    const payments = getSelectedPayments();
    
    // ✅ دریافت تخفیف کل - اصلاح شده
    const discountInput = document.getElementById('invoiceTotalDiscount');
    let discountValue = discountInput?.value || '0';
    // تبدیل اعداد فارسی به انگلیسی
    discountValue = toEnglishDigits(discountValue);
    // حذف کاما
    discountValue = discountValue.replace(/,/g, '');
    const totalDiscountAmount = parseInt(discountValue) || 0;
    
    if (!customerId) {
        toast.warning('لطفاً طرف حساب را انتخاب کنید');
        return;
    }
    if (!date) {
        toast.warning('لطفاً تاریخ فاکتور را وارد کنید');
        return;
    }
    if (invoiceItems.length === 0) {
        toast.warning('حداقل یک کالا به فاکتور اضافه کنید');
        return;
    }
    if (payments.length === 0) {
        toast.warning('حداقل یک روش تسویه را انتخاب کنید');
        return;
    }
    
    // محاسبه مجموع تخفیف‌ها (تخفیف محصولات + تخفیف کل)
    const itemsTotalDiscount = invoiceItems.reduce((sum, item) => sum + item.discountAmount, 0);
    const totalDiscount = itemsTotalDiscount + totalDiscountAmount;
    
    // محاسبه قیمت نهایی با تخفیف کل
    const totalFinalPrice = invoiceItems.reduce((sum, item) => sum + item.finalPrice, 0);
    const finalTotalWithDiscount = Math.max(0, totalFinalPrice - totalDiscountAmount);
    
    // جمع‌آوری داده‌ها
    const currentInvoiceNumber = document.getElementById('invoiceNumber').value;
    const data = {
        customer_id: parseInt(customerId),
        invoice_number: String(currentInvoiceNumber),
        date: date,
        due_date: dueDate,
        visitor: document.getElementById('invoiceVisitor').value.trim(),
        shipping_province: document.getElementById('invoiceShippingProvince').value,
        shipping_city: document.getElementById('invoiceShippingCity').value,
        shipping_phone: document.getElementById('invoiceShippingPhone').value.trim(),
        shipping_address: document.getElementById('invoiceShippingAddress').value.trim(),
        type: invoiceType,
        payment_type: "چند روش",
        payment_methods: payments,
        items: invoiceItems.map(item => ({
            name: item.name,
            qty: item.qty,
            price: item.price,
            discount: item.discount,
            total: item.total,
            discount_amount: item.discountAmount,
            final_price: item.finalPrice
        })),
        total_items: invoiceItems.reduce((sum, item) => sum + item.qty, 0),
        total_discount: totalDiscount,
        total_price: finalTotalWithDiscount
    };
    
    console.log('💰 داده‌های ارسالی:', {
        totalDiscountAmount,
        itemsTotalDiscount,
        totalDiscount,
        finalTotalWithDiscount,
        total_price: data.total_price
    });
    
    try {
        const btn = document.getElementById('saveInvoiceBtn');
        const orig = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ذخیره...';
        
        const isEditing = window.editingInvoiceId && window.editingInvoiceId > 0;
        const url = isEditing ? `/api/invoices/${window.editingInvoiceId}` : '/api/invoices';
        const method = isEditing ? 'PUT' : 'POST';
        
        console.log(`📤 ${isEditing ? 'ویرایش' : 'ثبت'} فاکتور شماره:`, currentInvoiceNumber);
        console.log('💰 تخفیف کل:', totalDiscountAmount, 'تومان');
        
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        const responseText = await response.text();
        
        if (!response.ok) {
            let errorMessage = isEditing ? 'خطا در ویرایش فاکتور' : 'خطا در ذخیره فاکتور';
            try {
                const errorData = JSON.parse(responseText);
                if (Array.isArray(errorData.detail)) {
                    errorMessage = errorData.detail.map(e => e.msg || JSON.stringify(e)).join(', ');
                } else {
                    errorMessage = errorData.detail || errorMessage;
                }
            } catch (e) {
                errorMessage = responseText || errorMessage;
            }
            throw new Error(errorMessage);
        }
        
        const result = JSON.parse(responseText);
        toast.success(`فاکتور شماره ${result.invoice_number} با موفقیت ${isEditing ? 'ویرایش' : 'ثبت'} شد`);
        
        window.editingInvoiceId = null;
        const saveBtn = document.getElementById('saveInvoiceBtn');
        if (saveBtn) {
            saveBtn.innerHTML = '<i class="fas fa-save"></i> ذخیره فاکتور';
            delete saveBtn.dataset.editing;
        }
        
        resetFormOnly();
        
        if (!isEditing) {
            await generateInvoiceNumber();
        }
        
        btn.innerHTML = orig;
        btn.disabled = false;
        
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا: ' + error.message);
        const btn = document.getElementById('saveInvoiceBtn');
        btn.innerHTML = '<i class="fas fa-save"></i> ذخیره فاکتور';
        btn.disabled = false;
    }
}

// ============================================
// تابع ریست فرم بدون تغییر شماره
// ============================================
function resetFormOnly() {
    // ✅ ریست آیتم‌ها - باید حتماً آرایه رو خالی کنه
    invoiceItems = [];
    invoiceItems.length = 0;
    invoiceTotalDiscount = 0;
    window.invoiceItems = invoiceItems;
    renderItems();
    updateSummary();
    
    // ریست فرم (به جز شماره فاکتور)
    document.getElementById('invoiceCustomer').value = '';
    document.getElementById('invoiceDate').value = getTodayJalali();
    document.getElementById('invoiceDueDate').value = '';
    document.getElementById('invoiceVisitor').value = '';
    document.getElementById('invoiceShippingProvince').value = '';
    document.getElementById('invoiceShippingCity').innerHTML = '<option value="">انتخاب شهر...</option>';
    document.getElementById('invoiceShippingPhone').value = '';
    document.getElementById('invoiceShippingAddress').value = '';
    document.getElementById('invoiceType').value = 'فروش';
    
    // ✅ ریست تخفیف کل
    document.getElementById('invoiceTotalDiscount').value = '۰';
    invoiceTotalDiscount = 0;
    document.getElementById('invoiceAfterDiscount').value = '۰ تومان';
    document.getElementById('invoiceFinalTotal').value = '۰ تومان';
    document.getElementById('invoiceFinalTotal').style.color = '#6366F1';
    
    // ریست چک‌باکس‌های تسویه
    document.querySelectorAll('.payment-checkbox').forEach(cb => cb.checked = false);
    document.querySelectorAll('.payment-amount').forEach(inp => inp.value = '');
    
    // ✅ ریست وضعیت ویرایش
    window.editingInvoiceId = null;
    const saveBtn = document.getElementById('saveInvoiceBtn');
    if (saveBtn) {
        saveBtn.innerHTML = '<i class="fas fa-save"></i> ذخیره فاکتور';
        delete saveBtn.dataset.editing;
    }
}

// ============================================
// ریست کامل فاکتور (با تغییر شماره) - برای دکمه "فاکتور جدید"
// ============================================
async function resetInvoice() {
    // ✅ ریست آیتم‌ها
    invoiceItems = [];
    invoiceItems.length = 0;
    invoiceTotalDiscount = 0;
    window.invoiceItems = invoiceItems;
    renderItems();
    updateSummary();
    
    // ریست فرم
    document.getElementById('invoiceCustomer').value = '';
    document.getElementById('invoiceDate').value = getTodayJalali();
    document.getElementById('invoiceDueDate').value = '';
    document.getElementById('invoiceVisitor').value = '';
    document.getElementById('invoiceShippingProvince').value = '';
    document.getElementById('invoiceShippingCity').innerHTML = '<option value="">انتخاب شهر...</option>';
    document.getElementById('invoiceShippingPhone').value = '';
    document.getElementById('invoiceShippingAddress').value = '';
    document.getElementById('invoiceType').value = 'فروش';
    
    document.querySelectorAll('.payment-checkbox').forEach(cb => cb.checked = false);
    document.querySelectorAll('.payment-amount').forEach(inp => inp.value = '');
    
    // ✅ ریست وضعیت ویرایش
    window.editingInvoiceId = null;
    const saveBtn = document.getElementById('saveInvoiceBtn');
    if (saveBtn) {
        saveBtn.innerHTML = '<i class="fas fa-save"></i> ذخیره فاکتور';
        delete saveBtn.dataset.editing;
    }
    
    // ✅ شماره جدید بگیر
    await generateInvoiceNumber();
    toast.info('فاکتور جدید آماده است');
}

// ============================================
// چاپ فاکتور
// ============================================
function printInvoice() {
    if (invoiceItems.length === 0) {
        toast.warning('هیچ کالایی برای چاپ وجود ندارد');
        return;
    }
    
    const customerName = document.getElementById('invoiceCustomer').selectedOptions[0]?.text || 'نامشخص';
    const date = document.getElementById('invoiceDate').value;
    const invoiceNumber = document.getElementById('invoiceNumber').value;
    const visitor = document.getElementById('invoiceVisitor').value || '-';
    const type = document.getElementById('invoiceType').value;
    const payments = getSelectedPayments();
    const paymentText = payments.map(p => `${p.method}: ${p.amount.toLocaleString()} تومان`).join(' - ');
    
    // ✅ محاسبه با تخفیف کل
    const totalPrice = invoiceItems.reduce((sum, item) => sum + item.finalPrice, 0);
    
    // ✅ دریافت تخفیف کل
    const discountInput = document.getElementById('invoiceTotalDiscount');
    let discountValue = discountInput?.value || '0';
    discountValue = toEnglishDigits(discountValue);
    discountValue = discountValue.replace(/,/g, '');
    const totalDiscountAmount = parseInt(discountValue) || 0;
    
    // ✅ قیمت نهایی با تخفیف کل
    const finalTotal = Math.max(0, totalPrice - totalDiscountAmount);
    
    let itemsHtml = '';
    invoiceItems.forEach((item, index) => {
        itemsHtml += `
            <tr>
                <td>${index + 1}</td>
                <td>${item.name}</td>
                <td>${item.qty}</td>
                <td>${item.price.toLocaleString()}</td>
                <td>${item.discount}%</td>
                <td>${item.finalPrice.toLocaleString()}</td>
            </tr>
        `;
    });
    
    const printWindow = window.open('', '_blank', 'width=800,height=600');
    printWindow.document.write(`
        <!DOCTYPE html>
        <html dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>فاکتور ${invoiceNumber}</title>
            <style>
                body { font-family: 'Vazirmatn', sans-serif; padding: 40px; background: #fff; color: #333; direction: rtl; }
                .print-header { text-align: center; border-bottom: 2px solid #6366F1; padding-bottom: 20px; margin-bottom: 20px; }
                .print-header h1 { color: #6366F1; margin: 0; }
                .print-info { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 20px; }
                .print-info .label { color: #666; font-weight: 500; }
                table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                th { background: #6366F1; color: #fff; padding: 10px; text-align: center; }
                td { padding: 8px 10px; border-bottom: 1px solid #eee; text-align: center; }
                .print-summary { display: flex; justify-content: flex-end; gap: 40px; margin-top: 20px; padding-top: 20px; border-top: 2px solid #6366F1; flex-wrap: wrap; }
                .print-summary .total { font-size: 20px; font-weight: 700; color: #6366F1; }
                .print-summary .discount { color: #EF4444; font-size: 16px; }
                .print-summary .final { color: #10b981; font-size: 22px; font-weight: 700; }
                .print-payments { margin-top: 10px; padding: 10px; background: #f5f5f5; border-radius: 8px; }
                .discount-row { background: #fef2f2; }
                .discount-row td { color: #EF4444; font-weight: 600; }
                .final-row td { color: #10b981; font-weight: 700; font-size: 18px; border-top: 2px solid #10b981; }
                @media print { body { padding: 20px; } }
            </style>
        </head>
        <body>
            <div class="print-header">
                <h1>فاکتور فروش</h1>
                <p style="color:#666;">شماره: ${invoiceNumber}</p>
            </div>
            <div class="print-info">
                <div><span class="label">طرف حساب:</span> ${customerName}</div>
                <div><span class="label">تاریخ:</span> ${date}</div>
                <div><span class="label">ویزیتور:</span> ${visitor}</div>
                <div><span class="label">نوع فاکتور:</span> ${type}</div>
            </div>
            ${paymentText ? `<div class="print-payments"><strong>روش‌های تسویه:</strong> ${paymentText}</div>` : ''}
            <table>
                <thead>
                    <tr><th>ردیف</th><th>نام کالا</th><th>تعداد</th><th>قیمت واحد</th><th>تخفیف</th><th>جمع</th></tr>
                </thead>
                <tbody>
                    ${itemsHtml}
                    ${totalDiscountAmount > 0 ? `
                        <tr class="discount-row">
                            <td colspan="5" style="text-align:left;">تخفیف کل</td>
                            <td>-${totalDiscountAmount.toLocaleString()} تومان</td>
                        </tr>
                    ` : ''}
                    <tr class="final-row">
                        <td colspan="5" style="text-align:left;">قابل پرداخت نهایی</td>
                        <td>${finalTotal.toLocaleString()} تومان</td>
                    </tr>
                </tbody>
            </table>
            <div class="print-summary">
                <div>جمع کل: <span class="total">${totalPrice.toLocaleString()} تومان</span></div>
                ${totalDiscountAmount > 0 ? `<div>تخفیف کل: <span class="discount">-${totalDiscountAmount.toLocaleString()} تومان</span></div>` : ''}
                <div>قابل پرداخت: <span class="final">${finalTotal.toLocaleString()} تومان</span></div>
            </div>
            <div style="text-align:center;margin-top:30px;color:#999;font-size:12px;">
                این فاکتور به صورت الکترونیکی صادر شده است
            </div>
        </body>
        </html>
    `);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 500);
}

// ============================================
// ارسال SMS
// ============================================
function sendSms() {
    const customerId = document.getElementById('invoiceCustomer').value;
    if (!customerId) {
        toast.warning('لطفاً مشتری را انتخاب کنید');
        return;
    }
    
    const phone = document.getElementById('invoiceShippingPhone').value.trim();
    if (!phone) {
        toast.warning('شماره تلفن برای ارسال SMS موجود نیست');
        return;
    }
    
    const invoiceNumber = document.getElementById('invoiceNumber').value;
    const totalPrice = invoiceItems.reduce((sum, item) => sum + item.finalPrice, 0);
    const message = `سلام، فاکتور شماره ${invoiceNumber} به مبلغ ${totalPrice.toLocaleString()} تومان برای شما صادر شد. با تشکر`;
    
    if (window.confirm(`ارسال SMS به شماره ${phone}؟\n\n${message}`)) {
        toast.success('SMS با موفقیت ارسال شد');
    }
}

async function fillInvoiceForm(invoice) {
    try {
        // ✅ ریست کامل قبل از پر کردن
        invoiceItems = [];
        invoiceItems.length = 0;
        invoiceTotalDiscount = 0;
        window.invoiceItems = invoiceItems;
        
        // تنظیم شماره فاکتور
        const numberInput = document.getElementById('invoiceNumber');
        if (numberInput) {
            numberInput.value = invoice.invoice_number;
            invoiceNumberCounter = parseInt(invoice.invoice_number);
            window.invoiceNumberCounter = parseInt(invoice.invoice_number);
        }
        
        // تنظیم مشتری
        const customerSelect = document.getElementById('invoiceCustomer');
        if (customerSelect && invoice.customer_id) {
            customerSelect.value = invoice.customer_id;
            // تریگر رویداد change برای پر کردن اطلاعات ارسال
            const event = new Event('change', { bubbles: true });
            customerSelect.dispatchEvent(event);
        }
        
        // تنظیم تاریخ
        const dateInput = document.getElementById('invoiceDate');
        if (dateInput && invoice.date) {
            dateInput.value = invoice.date;
        }
        
        // تنظیم تاریخ سررسید
        const dueDateInput = document.getElementById('invoiceDueDate');
        if (dueDateInput && invoice.due_date) {
            dueDateInput.value = invoice.due_date;
        }
        
        // تنظیم ویزیتور
        const visitorInput = document.getElementById('invoiceVisitor');
        if (visitorInput && invoice.visitor) {
            visitorInput.value = invoice.visitor;
        }
        
        // تنظیم نوع فاکتور
        const typeSelect = document.getElementById('invoiceType');
        if (typeSelect && invoice.type) {
            typeSelect.value = invoice.type;
        }
        
        // تنظیم اطلاعات ارسال
        const provinceSelect = document.getElementById('invoiceShippingProvince');
        if (provinceSelect && invoice.shipping_province) {
            provinceSelect.value = invoice.shipping_province;
            // تریگر رویداد change برای پر کردن شهرها
            const event = new Event('change', { bubbles: true });
            provinceSelect.dispatchEvent(event);
            // با تاخیر شهر را تنظیم کنیم
            setTimeout(() => {
                const citySelect = document.getElementById('invoiceShippingCity');
                if (citySelect && invoice.shipping_city) {
                    citySelect.value = invoice.shipping_city;
                }
            }, 100);
        }
        
        const phoneInput = document.getElementById('invoiceShippingPhone');
        if (phoneInput && invoice.shipping_phone) {
            phoneInput.value = invoice.shipping_phone;
        }
        
        const addressInput = document.getElementById('invoiceShippingAddress');
        if (addressInput && invoice.shipping_address) {
            addressInput.value = invoice.shipping_address;
        }
        
        // تنظیم روش‌های تسویه
        if (invoice.payment_methods) {
            try {
                const paymentMethods = typeof invoice.payment_methods === 'string' 
                    ? JSON.parse(invoice.payment_methods) 
                    : invoice.payment_methods;
                
                // ریست تمام چک‌باکس‌ها
                document.querySelectorAll('.payment-checkbox').forEach(cb => cb.checked = false);
                document.querySelectorAll('.payment-amount').forEach(inp => inp.value = '');
                
                paymentMethods.forEach(pm => {
                    const checkbox = document.querySelector(`.payment-checkbox[data-method="${pm.method}"]`);
                    if (checkbox) {
                        checkbox.checked = true;
                        const amountInput = document.querySelector(`.payment-amount[data-method="${pm.method}"]`);
                        if (amountInput && pm.amount) {
                            amountInput.value = toPersianDigits(pm.amount);
                        }
                    }
                });
            } catch (e) {
                console.warn('خطا در پردازش روش‌های تسویه:', e);
            }
        }

        const totalDiscountInput = document.getElementById('invoiceTotalDiscount');
        if (totalDiscountInput) {
            // محاسبه تخفیف کل = total_discount - مجموع تخفیف محصولات
            const itemsTotalDiscount = invoice.items?.reduce((sum, item) => sum + (item.discount_amount || 0), 0) || 0;
            // ✅ اینجا total_discount کل تخفیف (محصولات + کل) هست
            const totalDiscountValue = Math.max(0, (invoice.total_discount || 0) - itemsTotalDiscount);
            totalDiscountInput.value = totalDiscountValue > 0 ? toPersianDigits(formatNumber(totalDiscountValue)) : '۰';
            invoiceTotalDiscount = totalDiscountValue;
        }
        
        // تنظیم آیتم‌های فاکتور
        if (invoice.items && invoice.items.length > 0) {
            // پاک کردن آیتم‌های موجود
            invoiceItems.length = 0;
            // افزودن آیتم‌های جدید
            invoice.items.forEach(item => {
                invoiceItems.push({
                    name: item.name,
                    qty: item.qty,
                    price: item.price,
                    discount: item.discount || 0,
                    total: item.total || (item.qty * item.price),
                    discountAmount: item.discount_amount || 0,
                    finalPrice: item.final_price || (item.qty * item.price * (1 - (item.discount || 0) / 100))
                });
            });
            
            // رندر مجدد جدول و جمع‌بندی
            renderItems();
            updateSummary();
        }
        
        // ذخیره آیدی فاکتور برای ویرایش
        editingInvoiceId = invoice.id;
        window.editingInvoiceId = invoice.id;
        
        // تغییر دکمه ذخیره به "ویرایش فاکتور"
        const saveBtn = document.getElementById('saveInvoiceBtn');
        if (saveBtn) {
            saveBtn.innerHTML = '<i class="fas fa-edit"></i> ویرایش فاکتور';
            saveBtn.dataset.editing = invoice.id;
        }
        
        toast.info('فاکتور برای ویرایش آماده شد');
        
    } catch (error) {
        console.error('❌ خطا در fillInvoiceForm:', error);
        toast.error('خطا در پر کردن اطلاعات فاکتور');
    }
}


export {
    invoiceItems,
    renderItems,
    updateSummary,
    generateInvoiceNumber,
    resetInvoice,
    fillInvoiceForm
};

// همچنین متغیرهای سراسری را به صورت window نیز قرار می‌دهیم برای سازگاری
window.invoiceItems = invoiceItems;
window.renderItems = renderItems;
window.updateSummary = updateSummary;
window.generateInvoiceNumber = generateInvoiceNumber;
window.fillInvoiceForm = fillInvoiceForm;