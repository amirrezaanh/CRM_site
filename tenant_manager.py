// pages/tenants.js
'use strict';

import { auth } from '../js/auth.js';
import { toast } from '../js/components.js';

let tenantsData = [];

export async function loadTenants(container) {
    await fetchTenants();
    setupModalEvents();
}

async function fetchTenants() {
    const tbody = document.getElementById('tenantsTableBody');
    if (!tbody) return;
    
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:30px;color:#6C7293;"><i class="fas fa-spinner fa-spin" style="color:#6366F1;"></i> در حال بارگذاری...</td></tr>';
    
    try {
        const response = await fetch('/api/superadmin/tenants', { 
            headers: auth.getHeaders() 
        });
        
        if (!response.ok) throw new Error('خطا در دریافت لیست مجموعه‌ها');
        
        tenantsData = await response.json();
        updateStats();
        renderTable();
    } catch (error) {
        console.error(error);
        toast.error(error.message);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:30px;color:#F44336;"><i class="fas fa-exclamation-triangle"></i> خطا در بارگذاری داده‌ها</td></tr>';
    }
}

const toFa = (n) => (n || 0).toLocaleString('fa-IR');

function updateStats() {
    const total = tenantsData.length;
    const active = tenantsData.filter(t => t.is_active).length;
    
    const set = (id, v) => { 
        const el = document.getElementById(id); 
        if (el) el.textContent = toFa(v); 
    };
    
    set('statTotal', total);
    set('statActive', active);
    set('statInactive', total - active);
    set('tenantsCount', total);
}

function renderTable() {
    const tbody = document.getElementById('tenantsTableBody');
    if (!tbody) return;
    
    if (tenantsData.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:40px;color:#6C7293;"><i class="fas fa-folder-open" style="font-size:28px;display:block;margin-bottom:10px;color:#4A4D6A;"></i>هیچ مجموعه‌ای ثبت نشده است.</td></tr>';
        return;
    }
    
    tbody.innerHTML = tenantsData.map(t => {
        const badge = t.is_active
            ? '<span class="status-badge won">فعال</span>'
            : '<span class="status-badge lost">غیرفعال</span>';
        
        return `
        <tr>
            <td style="color:#6366F1;font-weight:700;">${t.id}</td>
            <td style="color:#FFFFFF;font-weight:600;text-align:right;">${t.name}</td>
            <td><code style="background:#1A1D2E;color:#A0A5D0;padding:3px 10px;border-radius:8px;font-size:12px;">${t.slug}</code></td>
            <td style="font-size:12px;color:#6C7293;">${t.db_path || '-'}</td>
            <td>${badge}</td>
            <td>
                <div class="action-buttons">
                    <button class="action-btn" title="ویرایش"><i class="fas fa-edit"></i></button>
                    <button class="action-btn" title="حذف" style="color:#F44336;border-color:rgba(244,67,54,.2);"><i class="fas fa-trash"></i></button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

function setupModalEvents() {
    const modal = document.getElementById('addTenantModal');
    const btnAdd = document.getElementById('btnAddTenant');
    const btnClose = document.getElementById('closeTenantModal');
    const btnCancel = document.getElementById('cancelTenantBtn');
    const form = document.getElementById('addTenantForm');
    
    if (!modal || !btnAdd || !form) return;

    // ✅ اصلاح کلیدی: استفاده از کلاس active برای نمایش مودال
    const openModal = () => {
        modal.classList.add('active');
        modal.style.display = 'flex';
    };
    
    const closeModal = () => {
        modal.classList.remove('active');
        modal.style.display = 'none';
        form.reset();
    };

    btnAdd.onclick = openModal;
    btnClose.onclick = closeModal;
    btnCancel.onclick = closeModal;
    modal.onclick = (e) => { 
        if (e.target === modal) closeModal(); 
    };

    form.onsubmit = async (e) => {
        e.preventDefault();
        
        const submitBtn = form.querySelector('button[type="submit"]');
        const originalText = submitBtn.innerHTML;
        
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ثبت...';
        
        const fd = new FormData(form);
        
        try {
            const response = await fetch('/api/superadmin/tenants', {
                method: 'POST',
                headers: auth.getHeaders(),
                body: JSON.stringify({
                    name: fd.get('name'),
                    slug: fd.get('slug'),
                    admin_username: fd.get('admin_username'),
                    admin_password: fd.get('admin_password'),
                    admin_full_name: fd.get('admin_username')
                })
            });
            
            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(err.detail || 'خطا در ثبت مجموعه');
            }
            
            toast.success('مجموعه جدید با موفقیت ایجاد شد');
            closeModal();
            await fetchTenants();
            
        } catch (error) {
            toast.error(error.message);
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalText;
        }
    };
}