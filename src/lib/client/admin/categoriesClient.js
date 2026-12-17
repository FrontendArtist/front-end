export async function fetchAdminCategories() {
    const res = await fetch('/api/admin/categories');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'خطا در دریافت دسته‌بندی‌ها');
    return data; // { categories }
}

export async function createAdminCategory(payload) {
    const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'خطا در ایجاد دسته‌بندی');
    return data;
}

export async function updateAdminCategory(documentId, payload) {
    const res = await fetch(`/api/admin/categories/${documentId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'خطا در بروزرسانی دسته‌بندی');
    return data;
}

export async function toggleCategoryPublish(documentId, isPublished) {
    return updateAdminCategory(documentId, {
        publishedAt: isPublished ? new Date().toISOString() : null,
    });
}

export async function deleteAdminCategory(documentId) {
    const res = await fetch(`/api/admin/categories/${documentId}`, {
        method: 'DELETE',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'خطا در حذف دسته‌بندی');
    return data;
}
