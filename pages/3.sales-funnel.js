// pages/3.sales-funnel.js
'use strict';

import { toast, Modal } from '../js/components.js';
import { getCustomers, getCustomerById } from '../js/api.js';
import { auth } from '../js/auth.js';

const API_BASE = '/api';

const FUNNEL_STAGES = [
    { id: 'جدید', label: 'جدید', icon: 'fa-user-plus' },
    { id: 'تماس اولیه', label: 'تماس اولیه', icon: 'fa-phone' },
    { id: 'نیازسنجی شده', label: 'نیازسنجی شده', icon: 'fa-clipboard-list' },
    { id: 'پیگیری', label: 'پیگیری', icon: 'fa-clock' },
    { id: 'پیش فاکتور ارسال شده', label: 'پیش فاکتور', icon: 'fa-file-invoice' },
    { id: 'در انتظار پرداخت', label: 'در انتظار پرداخت', icon: 'fa-hourglass-half' },
    { id: 'فروش موفق', label: 'فروش موفق', icon: 'fa-trophy', isWon: true },
    { id: 'باخت', label: 'باخت', icon: 'fa-times-circle', isLost: true }
];

let allCustomers = [];
let currentDragData = null;
let funnelStats = {};

export async function loadFunnelPage(container) {
    await loadFunnelData();
    setupFunnelEvents();
}

async function loadFunnelData() {
    try {
        const result = await getCustomers(1, 999);
        allCustomers = result.data || [];
        const statsResponse = await fetch(`${API_BASE}/funnel/stats`);
        if (statsResponse.ok) {
            funnelStats = await statsResponse.json();
        }
        renderFunnel();
        updateFunnelStats();
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا در بارگذاری قیف فروش');
    }
}

function renderFunnel() {
    const container = document.getElementById('funnelStages');
    if (!container) return;

    let html = '';
    FUNNEL_STAGES.forEach(stage => {
        const customers = allCustomers.filter(c => c.status === stage.id);
        const total = funnelStats[stage.id]?.count || 0;
        const totalValue = funnelStats[stage.id]?.total || 0;
        const totalAll = allCustomers.length || 1;
        const percent = Math.round((total / totalAll) * 100);

        let extraClass = '';
        if (stage.isWon) extraClass = 'funnel-stage-won';
        if (stage.isLost) extraClass = 'funnel-stage-lost';

        html += `
            <div class="funnel-stage ${extraClass}" data-stage="${stage.id}">
                <div class="funnel-stage-header">
                    <span class="funnel-stage-name">
                        <i class="fas ${stage.icon}"></i> ${stage.label}
                    </span>
                    <div class="funnel-stage-stats">
                        <span class="funnel-stage-count">${toPersianDigits(total)}</span>
                        <span class="funnel-stage-percent">${toPersianDigits(percent)}%</span>
                    </div>
                </div>
                <div class="funnel-cards" data-stage="${stage.id}">
                    ${customers.map(c => renderCard(c, stage)).join('')}
                    ${customers.length === 0 ? `
                        <div style="text-align:center;color:#4A4D6A;font-size:12px;padding:8px 16px;white-space:nowrap;">
                            <i class="fas fa-inbox" style="margin-left:6px;"></i> خالی
                        </div>
                    ` : ''}
                </div>
                ${totalValue > 0 ? `
                    <div class="funnel-stage-total">
                        💰 ${toPersianDigits(totalValue.toLocaleString())} تومان
                    </div>
                ` : ''}
            </div>
        `;
    });

    container.innerHTML = html;
    setupDragAndDrop();
}

function renderCard(customer, stage) {
    const fullName = `${customer.first_name} ${customer.last_name}`;
    let extraClass = '';
    
    if (stage.isWon) extraClass = 'funnel-card-won';
    if (stage.isLost) extraClass = 'funnel-card-lost';

    return `
        <div class="funnel-card ${extraClass}" draggable="${auth.hasAnyPermission(['funnel.move', 'customer.status']) ? 'true' : 'false'}" data-customer-id="${customer.id}" data-status="${customer.status}">
            <div class="funnel-card-name">${fullName}</div>
            <div class="funnel-card-phone">${toPersianDigits(customer.phone)}</div>
            ${customer.price > 0 ? `<div class="funnel-card-price">💰 ${toPersianDigits(customer.price.toLocaleString())}</div>` : ''}
            <div class="funnel-card-actions">
                <button class="btn-view" onclick="window.funnelViewCustomer(${customer.id})" title="مشاهده جزئیات">
                    <i class="fas fa-eye"></i>
                </button>
            </div>
        </div>
    `;
}

function updateFunnelStats() {
    const total = allCustomers.length;
    const active = allCustomers.filter(c => !['فروش موفق', 'باخت'].includes(c.status)).length;
    const won = allCustomers.filter(c => c.status === 'فروش موفق').length;
    const lost = allCustomers.filter(c => c.status === 'باخت').length;
    const conversion = total > 0 ? Math.round((won / total) * 100) : 0;

    document.getElementById('funnelTotal').textContent = toPersianDigits(total);
    document.getElementById('funnelActive').textContent = toPersianDigits(active);
    document.getElementById('funnelWon').textContent = toPersianDigits(won);
    document.getElementById('funnelLost').textContent = toPersianDigits(lost);
    document.getElementById('funnelTotalCustomers').textContent = toPersianDigits(total);
}

function setupDragAndDrop() {
    document.querySelectorAll('.funnel-card').forEach(card => {
        card.addEventListener('dragstart', handleDragStart);
        card.addEventListener('dragend', handleDragEnd);
    });
    document.querySelectorAll('.funnel-stage').forEach(stage => {
        stage.addEventListener('dragover', e => e.preventDefault());
        stage.addEventListener('dragenter', e => e.target.closest('.funnel-stage')?.classList.add('drag-over'));
        stage.addEventListener('dragleave', e => e.target.closest('.funnel-stage')?.classList.remove('drag-over'));
        stage.addEventListener('drop', handleDrop);
    });
}

function handleDragStart(e) {
    const card = e.target.closest('.funnel-card');
    if (!card) return;
    currentDragData = { id: parseInt(card.dataset.customerId), status: card.dataset.status };
    card.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', card.dataset.customerId);
}

function handleDragEnd(e) {
    e.target.closest('.funnel-card')?.classList.remove('dragging');
    document.querySelectorAll('.funnel-stage').forEach(s => s.classList.remove('drag-over'));
}

async function handleDrop(e) {
    e.preventDefault();
    if (!auth.hasAnyPermission(['funnel.move', 'customer.status'])) {
        toast.error('دسترسی تغییر مرحله قیف را ندارید');
        return;
    }
    const stage = e.target.closest('.funnel-stage');
    if (!stage) {
        toast.error('مرحله یافت نشد');
        return;
    }
    stage.classList.remove('drag-over');

    const newStatus = stage.dataset.stage;
    const customerId = parseInt(e.dataTransfer.getData('text/plain'));
    
    console.log('📥 Drop:', { customerId, newStatus, currentDragData });
    
    if (!customerId || isNaN(customerId)) {
        toast.error('شناسه مشتری نامعتبر');
        return;
    }
    
    if (!newStatus || newStatus.trim() === '') {
        toast.error('وضعیت نامعتبر');
        return;
    }
    
    const validStatuses = ['جدید', 'تماس اولیه', 'نیازسنجی شده', 'پیگیری', 'پیش فاکتور ارسال شده', 'در انتظار پرداخت', 'فروش موفق', 'باخت'];
    if (!validStatuses.includes(newStatus)) {
        toast.error('وضعیت نامعتبر');
        return;
    }
    
    if (currentDragData && currentDragData.status === newStatus) {
        toast.info('همان مرحله قبلی');
        return;
    }

    const customer = allCustomers.find(c => c.id === customerId);
    if (!customer) {
        toast.error('مشتری یافت نشد');
        return;
    }

    await updateCustomerStatus(customerId, newStatus);
}

async function updateCustomerStatus(customerId, newStatus) {
    try {
        if (!newStatus || newStatus.trim() === '') {
            throw new Error('وضعیت نمی‌تواند خالی باشد');
        }
        
        newStatus = newStatus.trim();
        
        console.log('📤 ارسال به سرور:', { customerId, newStatus });
        
        const payload = { 
            status: newStatus
        };
        
        const response = await fetch(`${API_BASE}/funnel/customer/${customerId}/status`, {
            method: 'PUT',
            headers: { 
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify(payload)
        });
        
        const responseText = await response.text();
        console.log('📥 Response:', response.status, responseText);
        
        if (!response.ok) {
            let errorDetail = 'خطا در به‌روزرسانی';
            try {
                const errorData = JSON.parse(responseText);
                if (errorData.detail) {
                    if (Array.isArray(errorData.detail)) {
                        errorDetail = errorData.detail.map(d => d.msg || JSON.stringify(d)).join(', ');
                    } else {
                        errorDetail = errorData.detail;
                    }
                } else {
                    errorDetail = responseText || `خطا ${response.status}`;
                }
            } catch (e) {
                errorDetail = responseText || `خطا ${response.status}`;
            }
            throw new Error(errorDetail);
        }
        
        const result = JSON.parse(responseText);
        console.log('✅ پاسخ سرور:', result);
        
        const customer = allCustomers.find(c => c.id === parseInt(customerId));
        if (customer) {
            customer.status = newStatus;
        }
        
        renderFunnel();
        updateFunnelStats();
        
        toast.success('وضعیت مشتری به‌روزرسانی شد');
        
    } catch (error) {
        console.error('❌ خطا در updateCustomerStatus:', error);
        toast.error(error.message || 'خطا در به‌روزرسانی وضعیت');
    }
}

function setupFunnelEvents() {
    document.getElementById('funnelRefresh')?.addEventListener('click', async () => {
        await loadFunnelData();
        toast.info('قیف فروش بروزرسانی شد');
    });

    document.getElementById('closeFunnelCustomer')?.addEventListener('click', () => {
        new Modal('funnelCustomerModal').close();
    });
    
    // بستن مودال با کلیک روی پس‌زمینه
    document.getElementById('funnelCustomerModal')?.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) {
            new Modal('funnelCustomerModal').close();
        }
    });
}

window.funnelViewCustomer = async function(id) {
    try {
        const customer = await getCustomerById(id);
        if (!customer) { 
            toast.error('مشتری یافت نشد'); 
            return; 
        }
        
        const fullName = `${customer.first_name} ${customer.last_name}`;
        document.getElementById('funnelCustomerName').textContent = fullName;
        
        document.getElementById('funnelCustomerContent').innerHTML = `
            <div class="details-section">
                <div class="details-section-title"><i class="fas fa-user"></i> اطلاعات شخصی</div>
                <div class="details-grid">
                    <div class="details-item"><span class="label">نام</span><span class="value">${customer.first_name || '-'}</span></div>
                    <div class="details-item"><span class="label">نام خانوادگی</span><span class="value">${customer.last_name || '-'}</span></div>
                    <div class="details-item"><span class="label">تلفن</span><span class="value">${toPersianDigits(customer.phone)}</span></div>
                    <div class="details-item"><span class="label">وضعیت</span><span class="value"><span class="details-status-badge ${getStatusClass(customer.status)}">${customer.status || '-'}</span></span></div>
                </div>
            </div>
            <div class="details-section">
                <div class="details-section-title"><i class="fas fa-info-circle"></i> اطلاعات تکمیلی</div>
                <div class="details-grid">
                    <div class="details-item"><span class="label">استان</span><span class="value">${customer.province || '-'}</span></div>
                    <div class="details-item"><span class="label">شهر</span><span class="value">${customer.city || '-'}</span></div>
                    <div class="details-item"><span class="label">محصول</span><span class="value">${customer.product || '-'}</span></div>
                    <div class="details-item"><span class="label">مبلغ</span><span class="value">${customer.price > 0 ? toPersianDigits(customer.price.toLocaleString()) + ' تومان' : '-'}</span></div>
                    <div class="details-item"><span class="label">نماینده</span><span class="value">${customer.representative || '-'}</span></div>
                    <div class="details-item"><span class="label">تاریخ ثبت</span><span class="value">${customer.date || '-'}</span></div>
                    ${customer.address ? `
                        <div class="details-item full-width">
                            <span class="label">آدرس</span>
                            <span class="value address-value">${customer.address}</span>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
        
        new Modal('funnelCustomerModal').open();
    } catch (error) {
        console.error('❌ خطا:', error);
        toast.error('خطا در دریافت اطلاعات');
    }
};

function getStatusClass(status) {
    const map = {
        'جدید': 'new',
        'تماس اولیه': 'first-contact',
        'نیازسنجی شده': 'need-analysis',
        'پیگیری': 'follow-up',
        'پیش فاکتور ارسال شده': 'proforma-sent',
        'در انتظار پرداخت': 'waiting-payment',
        'فروش موفق': 'won',
        'باخت': 'lost'
    };
    return map[status] || 'new';
}

function toPersianDigits(num) {
    if (num === undefined || num === null) return '';
    return num.toString().replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);
}