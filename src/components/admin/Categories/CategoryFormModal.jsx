'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FolderTree, Save, Trash2, UploadCloud, X } from 'lucide-react';
import AdminModal from '../Shared/AdminModal';
import AdminField, { AdminInput } from '../Shared/AdminField';
import AdminSelect from '../Shared/AdminSelect';
import AdminButton from '../Shared/AdminButton';
import { STRAPI_API_URL } from '@/lib/api';
import { uploadMedia } from '@/lib/client/admin/mediaClient';
import { createAdminCategory, updateAdminCategory } from '@/lib/client/admin/categoriesClient';
import { buildParentSelectOptions, slugifyCategoryName } from '@/lib/admin/categoryTreeUtils';
import styles from './Categories.module.scss';

function resolveImageUrl(url) {
    if (!url) return '';
    if (url.startsWith('http') || url.startsWith('data:') || url.startsWith('blob:')) return url;
    return `${STRAPI_API_URL}${url}`;
}

export default function CategoryFormModal({
    isOpen,
    onClose,
    category = null,
    defaultParentId = null,
    allCategories = [],
    onSaved,
    onToast,
}) {
    const isEdit = Boolean(category);
    const fileInputRef = useRef(null);

    const [name, setName] = useState('');
    const [slug, setSlug] = useState('');
    const [slugTouched, setSlugTouched] = useState(false);
    const [parentDocumentId, setParentDocumentId] = useState('');
    const [isPublished, setIsPublished] = useState(true);
    const [existingImage, setExistingImage] = useState(null);
    const [newImageFile, setNewImageFile] = useState(null);
    const [newImagePreview, setNewImagePreview] = useState('');
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setName(category?.name || '');
        setSlug(category?.slug || '');
        setSlugTouched(Boolean(category));
        setParentDocumentId(
            category ? (category.parentDocumentId || '') : (defaultParentId || '')
        );
        setIsPublished(category ? Boolean(category.publishedAt) : true);
        setExistingImage(category?.image || null);
        setNewImageFile(null);
        setNewImagePreview('');
        setErrors({});
    }, [isOpen, category, defaultParentId]);

    const parentOptions = useMemo(
        () => buildParentSelectOptions(allCategories, category?.documentId || null),
        [allCategories, category?.documentId]
    );

    const handleNameChange = (e) => {
        const val = e.target.value;
        setName(val);
        if (!isEdit && !slugTouched) {
            setSlug(slugifyCategoryName(val));
        }
        if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
    };

    const handleSlugChange = (e) => {
        setSlugTouched(true);
        setSlug(e.target.value);
        if (errors.slug) setErrors((prev) => ({ ...prev, slug: '' }));
    };

    const handleFileSelect = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            onToast?.('لطفاً فقط فایل تصویری انتخاب کنید', 'error');
            return;
        }
        setNewImageFile(file);
        const reader = new FileReader();
        reader.onload = (ev) => {
            setNewImagePreview(typeof ev.target?.result === 'string' ? ev.target.result : '');
        };
        reader.readAsDataURL(file);
    };

    const handleRemoveImage = () => {
        setExistingImage(null);
        setNewImageFile(null);
        setNewImagePreview('');
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const nextErrors = {};
        if (!name.trim()) nextErrors.name = 'نام دسته‌بندی الزامی است';
        if (!slug.trim()) nextErrors.slug = 'اسلاگ دسته‌بندی الزامی است';
        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            return;
        }

        setSaving(true);
        try {
            let imageId = existingImage?.id || null;
            if (newImageFile) {
                const formData = new FormData();
                formData.append('path', 'media/categories');
                formData.append('files', newImageFile);
                const uploaded = await uploadMedia(formData);
                if (Array.isArray(uploaded) && uploaded[0]?.id) {
                    imageId = uploaded[0].id;
                }
            }

            const payload = {
                name: name.trim(),
                slug: slug.trim(),
                parent: parentDocumentId || null,
                image: imageId,
                isPublished,
            };

            const res = isEdit
                ? await updateAdminCategory(category.documentId, payload)
                : await createAdminCategory(payload);

            if (res?.category) {
                onSaved?.(res.category, isEdit);
            }
            onToast?.(
                isEdit ? `دسته‌بندی «${name.trim()}» بروزرسانی شد` : `دسته‌بندی «${name.trim()}» ایجاد شد`,
                'success'
            );
            onClose?.();
        } catch (err) {
            onToast?.(err.message || 'خطا در ذخیره دسته‌بندی', 'error');
        } finally {
            setSaving(false);
        }
    };

    const previewSrc = newImagePreview || resolveImageUrl(existingImage?.url);
    const modalTitle = isEdit
        ? `ویرایش دسته‌بندی: ${category.name}`
        : defaultParentId
            ? 'افزودن زیر‌دسته جدید'
            : 'ایجاد دسته‌بندی جدید';

    return (
        <AdminModal
            isOpen={isOpen}
            onClose={() => !saving && onClose?.()}
            title={modalTitle}
            icon={FolderTree}
            size="md"
            closeOnOverlay={!saving}
            footer={
                <>
                    <AdminButton variant="secondary" onClick={onClose} disabled={saving}>
                        انصراف
                    </AdminButton>
                    <AdminButton
                        type="submit"
                        form="category-form-modal"
                        variant="primary"
                        icon={Save}
                        loading={saving}
                    >
                        {isEdit ? 'ذخیره تغییرات' : 'ایجاد دسته‌بندی'}
                    </AdminButton>
                </>
            }
        >
            <form id="category-form-modal" onSubmit={handleSubmit} className={styles.formGrid}>
                <AdminField label="نام دسته‌بندی" htmlFor="cat-name" required error={errors.name}>
                    <AdminInput
                        id="cat-name"
                        value={name}
                        onChange={handleNameChange}
                        placeholder="مثلاً: کتاب‌های اخلاق و عرفان"
                        hasError={Boolean(errors.name)}
                    />
                </AdminField>

                <AdminField
                    label="اسلاگ (نشانی یکتا)"
                    htmlFor="cat-slug"
                    required
                    error={errors.slug}
                    hint="فقط حروف، اعداد و خط تیره؛ در آدرس فروشگاه استفاده می‌شود."
                >
                    <AdminInput
                        id="cat-slug"
                        value={slug}
                        onChange={handleSlugChange}
                        placeholder="ethics-books"
                        hasError={Boolean(errors.slug)}
                        dir="ltr"
                    />
                </AdminField>

                <AdminField
                    label="دستهٔ والد"
                    hint="برای ایجاد دستهٔ اصلی (سطح اول)، گزینهٔ «بدون والد» را انتخاب کنید."
                >
                    <AdminSelect
                        value={parentDocumentId}
                        onChange={setParentDocumentId}
                        options={parentOptions}
                        ariaLabel="انتخاب دسته والد"
                    />
                </AdminField>

                <AdminField label="تصویر دسته‌بندی">
                    <div className={styles.imageBox}>
                        {previewSrc && (
                            <div className={styles.imagePreviewWrap}>
                                <img src={previewSrc} alt={name || 'تصویر دسته‌بندی'} className={styles.imagePreview} />
                                <button
                                    type="button"
                                    className={styles.imageRemoveBtn}
                                    onClick={handleRemoveImage}
                                    aria-label="حذف تصویر"
                                    title="حذف تصویر"
                                >
                                    <X size={12} aria-hidden="true" />
                                </button>
                            </div>
                        )}
                        <label className={styles.uploadLabel}>
                            <UploadCloud size={16} aria-hidden="true" />
                            <span>{previewSrc ? 'تغییر تصویر' : 'انتخاب تصویر'}</span>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleFileSelect}
                                className={styles.hiddenInput}
                            />
                        </label>
                        {previewSrc && (
                            <AdminButton
                                variant="ghost"
                                size="sm"
                                icon={Trash2}
                                onClick={handleRemoveImage}
                            >
                                حذف تصویر
                            </AdminButton>
                        )}
                    </div>
                </AdminField>

                <label className={styles.checkboxRow}>
                    <input
                        type="checkbox"
                        className={styles.checkboxInput}
                        checked={isPublished}
                        onChange={(e) => setIsPublished(e.target.checked)}
                    />
                    <span>انتشار در سایت (در صورت غیرفعال بودن به‌صورت پیش‌نویس ذخیره می‌شود)</span>
                </label>
            </form>
        </AdminModal>
    );
}
