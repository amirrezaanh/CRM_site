// pages/10.tenants.js
import { auth } from '../js/auth.js';
import { toast, Modal } from '../js/components.js';

let tenantsData = [];

export async function loadTenants(container) {
    await fetchTenants();
    setupModalEvents();
}

async function fetchTenants() {
    const tbody = document.getElementById('tenantsTableBody');
    tbody.innerHTML = '<tr><td colspan="6" style="text-align: center;"><i class="fas fa-spinner fa-spin"></i> در حال دریافت اطلاعات...</td></tr>';

    try {
        const response = await fetch('/api/superadmin/tenants', {
            headers: auth.getHeaders()
        });

        if (!response.ok) throw new Error('خطا در دریافت لیست مجموعه‌ها');

        tenantsData = await response.json();
        renderTable();
    } catch (error) {
        console.error(error);
        toast.error(error.message);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: red;">خطا در بارگذاری داده‌ها</td></tr>';
    }
}

function renderTable() {
    const tbody = document.getElementById('tenantsTableBody');
    if (tenantsData.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align: center;">هیچ مجموعه‌ای ثبت نشده است.</td></tr>';
        return;
    }

    tbody.innerHTML = tenantsData.map(tenant => `
        <tr>
            <td>${tenant.id}</td>
            <td><strong>${tenant.name}</strong></td>
            <td><code>${tenant.slug}</code></td>
            <td style="font-size: 0.85em; color: #6C7293;">${tenant.db_path}</td>
            <td>
                <span class="badge ${tenant.is_active ? 'badge-success' : 'badge-danger'}">
                    ${tenant.is_active ? 'فعال' : 'غیرفعال'}
                </span>
            </td>
            <td>
                <button class="btn btn-sm btn-secondary" onclick="alert('قابلیت ویرایش به زودی اضافه می‌شود')">
                    <i class="fas fa-edit"></i>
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
    
    // بستن مودال با کلیک بیرون از آن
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
            await fetchTenants(); // رفرش جدول
        } catch (error) {
            toast.error(error.message);
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalText;
        }
    });
}