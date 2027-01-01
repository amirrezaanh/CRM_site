// pages/10.tenants.js
import { auth } from '../js/auth.js';
import { toast } from '../js/components.js';

let tenantsData = [];

export async function loadTenants(container) {
    await fetchTenants();
    setupModalEvents();
}

async function fetchTenants() {
    const tbody = document.getElementById('tenantsTableBody');
    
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
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 40px; color: #EF4444;"><i class="fas fa-exclamation-triangle" style="font-size: 24px; display: block; margin-bottom: 10px;"></i>خطا در بارگذاری داده‌ها</td></tr>`;
    }
}

function updateStats() {
    const total = tenantsData.length;
    const active = tenantsData.filter(t => t.is_active).length;
    
    document.getElementById('statTotal').textContent = total.toLocaleString('fa-IR');
    document.getElementById('statActive').textContent = active.toLocaleString('fa-IR');
}

function renderTable() {
    const tbody = document.getElementById('tenantsTableBody');
    if (tenantsData.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 40px; color: #64748B;"><i class="fas fa-folder-open" style="font-size: 32px; display: block; margin-bottom: 10px; color: #CBD5E1;"></i>هیچ مجموعه‌ای ثبت نشده است.</td></tr>`;
        return;
    }

    tbody.innerHTML = tenantsData.map(tenant => `
        <tr>
            <td style="font-weight: 600; color: #6366F1;">#${tenant.id}</td>
            <td>
                <div style="font-weight: 600; color: #1E293B;">${tenant.name}</div>
                <div style="font-size: 0.8rem; color: #94A3B8;">${tenant.admin_username || 'بدون مدیر'}</div>
            </td>
            <td><code style="background: #F1F5F9; padding: 4px 8px; border-radius: 6px; color: #0F172A; font-size: 0.85rem;">${tenant.slug}</code></td>
            <td>
                <span class="badge ${tenant.is_active ? 'badge-success' : 'badge-danger'}">
                    ${tenant.is_active ? 'فعال' : 'غیرفعال'}
                </span>
            </td>
            <td style="color: #64748B; font-size: 0.9rem;">${tenant.created_at ? tenant.created_at.split('T')[0] : '-'}</td>
            <td style="text-align: center;">
                <button class="btn btn-sm" style="background: #F1F5F9; color: #475569; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer;" onclick="alert('قابلیت ویرایش به زودی اضافه می‌شود')" title="ویرایش">
                    <i class="fas fa-edit"></i>
                </button>
                <button class="btn btn-sm" style="background: #FEE2E2; color: #DC2626; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; margin-right: 5px;" title="حذف">
                    <i class="fas fa-trash"></i>
                </button>
            </td>
        </tr>
    `).join('');
}

function setupModalEvents() {
    const modal = document.getElementById('addTenantModal');
    const btnAdd = document.getElementById('btnAddTenant');
    const btnClose = document.getElementById('closeTenantModal');
    const btnCancel = document.getElementById('cancelTenantBtn');
    const form = document.getElementById('addTenantForm');

    const openModal = () => { modal.style.display = 'flex'; };
    const closeModal = () => { modal.style.display = 'none'; form.reset(); };

    btnAdd.addEventListener('click', openModal);
    btnClose.addEventListener('click', closeModal);
    btnCancel.addEventListener('click', closeModal);
    
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = form.querySelector('button[type="submit"]');
        const originalText = submitBtn.innerHTML;
        
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ثبت...';

        const formData = new FormData(form);
        const payload = {
            name: formData.get('name'),
            slug: formData.get('slug'),
            admin_username: formData.get('admin_username'),
            admin_password: formData.get('admin_password')
        };

        try {
            const response = await fetch('/api/superadmin/tenants', {
                method: 'POST',
                headers: auth.getHeaders(),
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                const err = await response.json();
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
    });
}