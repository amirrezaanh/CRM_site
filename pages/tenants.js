// pages/tenants.js
import { auth } from '../js/auth.js';
import { toast } from '../js/components.js';

let tenantsData = [];

// اعتبارسنجی slug
function isValidSlug(slug) {
    return /^[a-z0-9-]+$/.test(slug);
}

// ============================================
// تابع اصلی لود صفحه
// ============================================
export async function loadTenants(container) {
    await fetchTenants();
    setupAddModal();
    setupEditModal();
}

// ============================================
// دریافت لیست مجموعه‌ها
// ============================================
async function fetchTenants() {
    const tbody = document.getElementById('tenantsTableBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:30px;color:#6C7293;"><i class="fas fa-spinner fa-spin" style="color:#6366F1;"></i> در حال بارگذاری...</td></tr>';
    try {
        const response = await fetch('/api/superadmin/tenants', { headers: auth.getHeaders() });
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
    const active = tenantsData.filter(t => t.status === 'active').length;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = toFa(v); };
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
        const isActive = t.status === 'active';
        const badge = isActive
            ? '<span class="status-badge won">فعال</span>'
            : '<span class="status-badge lost">غیرفعال</span>';
        
        const toggleBtn = isActive
            ? `<button class="action-btn" title="غیرفعال کردن" onclick="window.toggleTenantStatus(${t.id}, 'inactive')" style="color:#FF9800;border-color:rgba(255,152,0,.2);"><i class="fas fa-pause-circle"></i></button>`
            : `<button class="action-btn" title="فعال کردن" onclick="window.toggleTenantStatus(${t.id}, 'active')" style="color:#4CAF50;border-color:rgba(76,175,80,.2);"><i class="fas fa-play-circle"></i></button>`;
        
        return `
        <tr>
            <td style="color:#6366F1;font-weight:700;">${t.id}</td>
            <td style="color:#FFFFFF;font-weight:600;text-align:right;">${t.name}</td>
            <td><code style="background:#1A1D2E;color:#A0A5D0;padding:3px 10px;border-radius:8px;font-size:12px;">${t.slug}</code></td>
            <td style="font-size:11px;color:#6C7293;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${t.db_path || ''}">${t.db_path || '-'}</td>
            <td>${badge}</td>
            <td>
                <div class="action-buttons">
                    ${toggleBtn}
                    <button class="action-btn" title="ویرایش" onclick="window.openEditTenant(${t.id})"><i class="fas fa-edit"></i></button>
                    <button class="action-btn" title="حذف" onclick="window.deleteTenant(${t.id})" style="color:#F44336;border-color:rgba(244,67,54,.2);"><i class="fas fa-trash"></i></button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

// ============================================
// مودال افزودن
// ============================================
function setupAddModal() {
    const modal = document.getElementById('addTenantModal');
    const btnAdd = document.getElementById('btnAddTenant');
    const btnClose = document.getElementById('closeAddModal');
    const btnCancel = document.getElementById('cancelAddBtn');
    const form = document.getElementById('addTenantForm');
    if (!modal || !btnAdd || !form) return;

    const openModal = () => { modal.classList.add('active'); modal.style.display = 'flex'; };
    const closeModal = () => { modal.classList.remove('active'); modal.style.display = 'none'; form.reset(); };

    btnAdd.onclick = openModal;
    btnClose.onclick = closeModal;
    btnCancel.onclick = closeModal;
    modal.onclick = (e) => { if (e.target === modal) closeModal(); };

    form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const slug = fd.get('slug');
        
        if (!isValidSlug(slug)) {
            toast.error('نامک فقط می‌تواند شامل حروف کوچک انگلیسی، عدد و خط تیره باشد');
            return;
        }
        
        const submitBtn = form.querySelector('button[type="submit"]');
        const originalText = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ثبت...';
        
        try {
            const response = await fetch('/api/superadmin/tenants', {
                method: 'POST',
                headers: auth.getHeaders(),
                body: JSON.stringify({
                    name: fd.get('name'),
                    slug: slug,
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

// ============================================
// مودال ویرایش
// ============================================
function setupEditModal() {
    const modal = document.getElementById('editTenantModal');
    const btnClose = document.getElementById('closeEditModal');
    const btnCancel = document.getElementById('cancelEditBtn');
    const form = document.getElementById('editTenantForm');
    if (!modal || !form) return;

    const closeModal = () => { modal.classList.remove('active'); modal.style.display = 'none'; form.reset(); };

    btnClose.onclick = closeModal;
    btnCancel.onclick = closeModal;
    modal.onclick = (e) => { if (e.target === modal) closeModal(); };

    form.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const slug = fd.get('slug');
        
        if (!isValidSlug(slug)) {
            toast.error('نامک فقط می‌تواند شامل حروف کوچک انگلیسی، عدد و خط تیره باشد');
            return;
        }
        
        const submitBtn = form.querySelector('button[type="submit"]');
        const originalText = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> در حال ذخیره...';
        const tenantId = document.getElementById('editTenantId').value;
        
        try {
            const response = await fetch(`/api/superadmin/tenants/${tenantId}`, {
                method: 'PUT',
                headers: auth.getHeaders(),
                body: JSON.stringify({
                    name: fd.get('name'),
                    slug: slug
                })
            });
            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(err.detail || 'خطا در ویرایش');
            }
            toast.success('مجموعه با موفقیت ویرایش شد');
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

// ============================================
// توابع سراسری (برای onclick در جدول)
// ============================================

window.toggleTenantStatus = async (id, newStatus) => {
    const label = newStatus === 'active' ? 'فعال' : 'غیرفعال';
    if (!confirm(`آیا از تغییر وضعیت به «${label}» مطمئن هستید؟`)) return;
    try {
        const response = await fetch(`/api/superadmin/tenants/${id}/status`, {
            method: 'PUT',
            headers: auth.getHeaders(),
            body: JSON.stringify({ status: newStatus })
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || 'خطا در تغییر وضعیت');
        }
        toast.success(`وضعیت به «${label}» تغییر کرد`);
        await fetchTenants();
    } catch (error) {
        toast.error(error.message);
    }
};

window.openEditTenant = (id) => {
    const tenant = tenantsData.find(t => t.id === id);
    if (!tenant) return;
    document.getElementById('editTenantId').value = tenant.id;
    document.getElementById('editName').value = tenant.name;
    document.getElementById('editSlug').value = tenant.slug;
    const modal = document.getElementById('editTenantModal');
    modal.classList.add('active');
    modal.style.display = 'flex';
};

window.deleteTenant = async (id) => {
    const tenant = tenantsData.find(t => t.id === id);
    if (!tenant) return;
    if (!confirm(`⚠️ آیا از حذف مجموعه «${tenant.name}» مطمئن هستید؟\nاین عمل غیرقابل بازگشت است و دیتابیس اختصاصی آن نیز حذف خواهد شد.`)) return;
    try {
        const response = await fetch(`/api/superadmin/tenants/${id}`, {
            method: 'DELETE',
            headers: auth.getHeaders()
        });
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || 'خطا در حذف');
        }
        toast.success('مجموعه با موفقیت حذف شد');
        await fetchTenants();
    } catch (error) {
        toast.error(error.message);
    }
};