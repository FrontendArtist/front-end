'use client';

/**
 * @file src/components/admin/Articles/ArticleForm.jsx
 * @description فرم ایجاد/ویرایش مقاله – Client Component
 */

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Editor } from '@tinymce/tinymce-react';
import { CheckCircle2, XCircle, Info, Save, FileText } from 'lucide-react';
import AdminBadge from '../Shared/AdminBadge';
import AdminButton from '../Shared/AdminButton';
import { uploadMedia } from '@/lib/client/admin/mediaClient';
import { createArticle, updateArticle } from '@/lib/client/admin/articlesClient';
import { STRAPI_API_URL } from '@/lib/api';
import styles from './Articles.module.scss';

const STRAPI_URL = STRAPI_API_URL;

// ─────────────────────────────────────────────────────────────────────────────
// Toast Helper
// ─────────────────────────────────────────────────────────────────────────────
function useToast() {
    const [toasts, setToasts] = useState([]);

    const addToast = (message, type = 'success') => {
        const id = Date.now();
        setToasts((prev) => [...prev, { id, message, type }]);
        setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
    };

    return { toasts, addToast };
}
const TOAST_ICONS = {
    success: <CheckCircle2 size={16} aria-hidden="true" />,
    error: <XCircle size={16} aria-hidden="true" />,
    info: <Info size={16} aria-hidden="true" />,
};

// ─────────────────────────────────────────────────────────────────────────────
// MultiSelect Helper Component
// ─────────────────────────────────────────────────────────────────────────────
function MultiSelect({ label, options, selectedIds, onChange, required }) {
    const [isOpen, setIsOpen] = useState(false);

    const toggleOption = (id) => {
        if (selectedIds.includes(id)) {
            onChange(selectedIds.filter((x) => x !== id));
        } else {
            onChange([...selectedIds, id]);
        }
    };

    const selectedItems = options.filter((o) => selectedIds.includes(o.documentId));

    return (
        <div className={styles.field}>
            <label>
                {required && <span className={styles.required}>*</span>}
                {label}
            </label>
            <div className={styles.multiSelect}>
                <div
                    className={styles.multiSelect__list}
                    onClick={() => setIsOpen(!isOpen)}
                >
                    {selectedItems.length === 0 ? (
                        <span className={styles.responsiveTextSm} style={{ opacity: 0.5, padding: '0.2rem' }}>
                            انتخاب کنید...
                        </span>
                    ) : (
                        selectedItems.map((item) => (
                            <span key={item.documentId} className={styles.multiSelect__tag}>
                                {item.title || item.name}
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        toggleOption(item.documentId);
                                    }}
                                >
                                    ×
                                </button>
                            </span>
                        ))
                    )}
                </div>

                {isOpen && (
                    <div className={styles.multiSelect__options}>
                        {options.map((opt) => {
                            const isSelected = selectedIds.includes(opt.documentId);
                            return (
                                <button
                                    key={opt.documentId}
                                    type="button"
                                    className={`${styles.multiSelect__option} ${isSelected ? styles['multiSelect__option--selected'] : ''}`}
                                    onClick={() => toggleOption(opt.documentId)}
                                >
                                    {opt.title || opt.name}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────
export default function ArticleForm({
    initialData = null,
    availableCategories = [],
    availableTags = [],
    availableCourses = [],
    availableProducts = [],
}) {
    const router = useRouter();
    const { toasts, addToast } = useToast();
    const editorRef = useRef(null);

    // Form state
    const [title, setTitle] = useState(initialData?.title || '');
    const [slug, setSlug] = useState(initialData?.slug || '');
    const [excerpt, setExcerpt] = useState(initialData?.excerpt || '');

    const [content, setContent] = useState(initialData?.content || '');
    const [cover, setCover] = useState(initialData?.cover || null);

    const [selectedCategories, setSelectedCategories] = useState(
        initialData?.articles_categories?.map((c) => c.documentId) || []
    );
    const [selectedTags, setSelectedTags] = useState(
        initialData?.tags?.map((t) => t.documentId) || []
    );

    // CTA & Featured Course/Product state
    const [enableCta, setEnableCta] = useState(
        initialData?.enable_cta !== undefined ? Boolean(initialData.enable_cta) : true
    );
    const [selectedCourse, setSelectedCourse] = useState(
        initialData?.featured_course?.documentId || initialData?.featured_course?.id || ''
    );
    const [selectedProduct, setSelectedProduct] = useState(
        initialData?.featured_product?.documentId || initialData?.featured_product?.id || ''
    );

    // UI state
    const [isSaving, setIsSaving] = useState(false);
    const [uploadingImage, setUploadingImage] = useState(false);
    const isEdit = !!initialData;
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => {
        setIsMounted(true);
    }, []);

    // ── Validation ──────────────────────────────────────────────────────────
    function validate() {
        if (!title.trim() || !slug.trim()) {
            addToast('عنوان و اسلاگ الزامی است.', 'error');
            return false;
        }
        return true;
    }

    // ── Image Upload ───────────────────────────────────────────────────────
    async function handleFileUpload(e) {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadingImage(true);
        const formData = new FormData();
        formData.append('path', 'media/articles');
        formData.append('files', file);

        try {
            const uploaded = await uploadMedia(formData);

            if (uploaded && uploaded.length > 0) {
                setCover(uploaded[0]);
                addToast('تصویر کاور با موفقیت آپلود شد.', 'success');
            }
        } catch (err) {
            console.error(err);
            addToast('خطا در آپلود تصویر', 'error');
        } finally {
            setUploadingImage(false);
            e.target.value = '';
        }
    }

    // ── Submit logic ───────────────────────────────────────────────────────
    async function handleSubmit(e, isDraft = false) {
        e.preventDefault();
        if (!validate()) return;

        setIsSaving(true);

        // Ensure get editor content
        const currentContent = editorRef.current ? editorRef.current.getContent() : content;

        const payload = {
            title,
            slug,
            excerpt,
            content: currentContent,
            articles_categories: selectedCategories,
            tags: selectedTags,
            enable_cta: enableCta,
            featured_course: selectedCourse || null,
            featured_product: selectedProduct || null,
        };

        if (cover?.id) {
            payload.cover = cover.id;
        }

        if (isDraft) {
            payload.publishedAt = null;
        } else {
            // اگر قبلاً منتشر شده همون رو نگه دار، وگرنه الآن رو بفرست
            payload.publishedAt = initialData?.publishedAt || new Date().toISOString();
        }

        if (isEdit) {
            payload.documentId = initialData.documentId;
        }

        try {
            if (isEdit) {
                await updateArticle(initialData.documentId, payload);
            } else {
                await createArticle(payload);
            }

            addToast(
                isEdit ? 'مقاله با موفقیت ویرایش شد.' : 'مقاله جدید با موفقیت ایجاد شد.',
                'success'
            );

            router.refresh();
            setTimeout(() => {
                router.push('/admin/articles');
            }, 1500);
        } catch (err) {
            console.error(err);
            addToast(err.message || 'خطا در ذخیره مقاله', 'error');
            setIsSaving(false);
        }
    }

    // ── Render ─────────────────────────────────────────────────────────────
    return (
        <>
            <form className={styles.formWrapper} onSubmit={(e) => e.preventDefault()}>
                <div className={styles.formGrid}>

                    {/* Title */}
                    <div className={styles.field}>
                        <label htmlFor="title">
                            <span className={styles.required}>*</span> عنوان مقاله
                        </label>
                        <input
                            id="title"
                            className={styles.input}
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="مثلا: راهنمای خرید قهوه"
                        />
                    </div>

                    {/* Slug */}
                    <div className={styles.field}>
                        <label htmlFor="slug">
                            <span className={styles.required}>*</span> اسلاگ (آدرس URL)
                        </label>
                        <input
                            id="slug"
                            className={styles.input}
                            value={slug}
                            onChange={(e) => setSlug(e.target.value)}
                            placeholder="مثلا: coffee-buying-guide"
                            style={{ direction: 'ltr', textAlign: 'left' }}
                        />
                        <span className={styles.hint}>
                            باید یکتای انگلیسی/انگلیسی-فارسی بدون خط فاصله اضافه باشد
                        </span>
                    </div>

                    {/* Excerpt */}
                    <div className={`${styles.field} ${styles['field--full']}`}>
                        <label htmlFor="excerpt">خلاصه (Excerpt)</label>
                        <textarea
                            id="excerpt"
                            className={styles.textarea}
                            style={{ minHeight: '80px' }}
                            value={excerpt}
                            onChange={(e) => setExcerpt(e.target.value)}
                            placeholder="توضیح کوتاه در مورد مقاله..."
                        />
                    </div>

                    {/* Content (TinyMCE) */}
                    <div className={`${styles.field} ${styles['field--full']}`}>
                        <label>محتوای مقاله</label>
                        {isMounted ? (
                            <Editor
                                tinymceScriptSrc="/tinymce/tinymce.min.js"
                                onInit={(_evt, editor) => editorRef.current = editor}
                                initialValue={initialData?.content || ''}
                                init={{
                                    height: 500,
                                    menubar: false,
                                    license_key: 'gpl',
                                    language: 'fa',
                                    language_url: '/tinymce/langs/fa.js',
                                    directionality: 'rtl',
                                    plugins: [
                                        'advlist', 'autolink', 'lists', 'link', 'image', 'charmap', 'preview',
                                        'anchor', 'searchreplace', 'visualblocks', 'code', 'fullscreen',
                                        'insertdatetime', 'media', 'table', 'code', 'help', 'wordcount'
                                    ],
                                    toolbar: 'undo redo | blocks | ' +
                                        'bold italic forecolor | alignright aligncenter alignleft alignjustify | ' +
                                        'bullist numlist outdent indent | ' +
                                        'table link image media | code preview fullscreen | removeformat',
                                    content_style: 'body { font-family:tahoma,arial,sans-serif; font-size:14px; direction: rtl; text-align: right; }'
                                }}
                            />
                        ) : (
                            <div style={{ height: 500, backgroundColor: 'color-mix(in srgb, var(--color-primary) 5%, transparent)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-primary)' }}>
                                در حال بارگذاری ویرایشگر...
                            </div>
                        )}
                    </div>

                    <h3 className={styles.sectionTitle}>دسته‌بندی و برچسب‌ها</h3>

                    {/* Categories */}
                    <MultiSelect
                        label="دسته‌بندی‌ها (Categories)"
                        options={availableCategories}
                        selectedIds={selectedCategories}
                        onChange={setSelectedCategories}
                    />

                    {/* Tags */}
                    <MultiSelect
                        label="برچسب‌ها (Tags)"
                        options={availableTags}
                        selectedIds={selectedTags}
                        onChange={setSelectedTags}
                    />

                    <h3 className={styles.sectionTitle}>پیشنهاد ویژه دوره مرتبط (CTA)</h3>

                    {/* Enable CTA Switch */}
                    <div className={`${styles.field} ${styles['field--full']}`}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer', fontWeight: 500 }}>
                            <input
                                type="checkbox"
                                checked={enableCta}
                                onChange={(e) => setEnableCta(e.target.checked)}
                                style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--color-primary)' }}
                            />
                            <span>نمایش بنر پیشنهاد ویژه دوره آموزشی در انتهای مقاله</span>
                        </label>
                    </div>

                    {/* Featured Course & Product Select */}
                    {enableCta && (
                        <>
                            <div className={styles.field}>
                                <label htmlFor="featuredCourse">انتخاب دوره آموزشی مرتبط</label>
                                <select
                                    id="featuredCourse"
                                    className={styles.input}
                                    value={selectedCourse}
                                    onChange={(e) => setSelectedCourse(e.target.value)}
                                >
                                    <option value="">بدون دوره مرتبط</option>
                                    {availableCourses.map((c) => (
                                        <option key={c.documentId || c.id} value={c.documentId || c.id}>
                                            {c.title} {c.slug ? `(${c.slug})` : ''}
                                        </option>
                                    ))}
                                </select>
                                <span className={styles.hint}>
                                    در صورت انتخاب، کارت پیشنهاد ویژه این دوره در صفحه مقاله نمایش داده می‌شود.
                                </span>
                            </div>

                            <div className={styles.field}>
                                <label htmlFor="featuredProduct">انتخاب محصول مرتبط</label>
                                <select
                                    id="featuredProduct"
                                    className={styles.input}
                                    value={selectedProduct}
                                    onChange={(e) => setSelectedProduct(e.target.value)}
                                >
                                    <option value="">بدون محصول مرتبط</option>
                                    {availableProducts.map((p) => (
                                        <option key={p.documentId || p.id} value={p.documentId || p.id}>
                                            {p.title} {p.slug ? `(${p.slug})` : ''}
                                        </option>
                                    ))}
                                </select>
                                <span className={styles.hint}>
                                    در صورت انتخاب، کارت پیشنهاد ویژه این محصول نیز با همان استایل شکیل در مقاله رندر می‌شود.
                                </span>
                            </div>
                        </>
                    )}

                    <h3 className={styles.sectionTitle}>تصویر کاور</h3>

                    {/* Cover Image Upload */}
                    <div className={`${styles.field} ${styles['field--full']}`}>
                        <label className={styles.imageUploadZone}>
                            <input
                                type="file"
                                accept="image/*"
                                onChange={handleFileUpload}
                                disabled={uploadingImage}
                            />
                            <span className={styles.uploadIcon}>
                                {uploadingImage ? '⏳' : '📥'}
                            </span>
                            <p>
                                {uploadingImage
                                    ? 'در حال آپلود، کمی صبر کنید...'
                                    : 'برای آپلود تصویر کاور جدید (یا تغییر) کلیک کنید یا فایل را بکشید.'}
                            </p>
                        </label>

                        {/* Cover image preview */}
                        {cover && (
                            <div className={styles.imagePreviewGrid}>
                                <div className={styles.imagePreviewItem} style={{ width: '160px', height: '100px' }}>
                                    <img
                                        src={cover.url ? (cover.url.startsWith('http') ? cover.url : `${STRAPI_URL}${cover.url}`) : ''}
                                        alt="Cover preview"
                                    />
                                    <button
                                        type="button"
                                        className={styles.imagePreviewItem__remove}
                                        onClick={() => setCover(null)}
                                        title="حذف تصویر"
                                    >
                                        ×
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                </div>

                {/* ── Actions ───────────────────────────────────────────────── */}
                <div className={styles.formActions}>
                    <AdminButton
                        type="button"
                        variant="primary"
                        icon={Save}
                        loading={isSaving}
                        disabled={isSaving}
                        onClick={(e) => handleSubmit(e, false)}
                    >
                        ذخیره و انتشار
                    </AdminButton>

                    <AdminButton
                        type="button"
                        variant="secondary"
                        icon={FileText}
                        disabled={isSaving}
                        onClick={(e) => handleSubmit(e, true)}
                    >
                        ذخیره به عنوان پیش‌نویس
                    </AdminButton>

                    <AdminButton
                        type="button"
                        variant="danger"
                        onClick={() => router.back()}
                    >
                        انصراف و بازگشت
                    </AdminButton>
                </div>
            </form>

            {/* ── Toasts ──────────────────────────────────────────────────────── */}
            <div className={styles.toastContainer} aria-live="polite">
                {toasts.map((t) => (
                    <div key={t.id} className={`${styles.toast} ${styles[`toast--${t.type}`]}`}>
                        <span className={styles.toastIcon}>{TOAST_ICONS[t.type]}</span>
                        {t.message}
                    </div>
                ))}
            </div>
        </>
    );
}
