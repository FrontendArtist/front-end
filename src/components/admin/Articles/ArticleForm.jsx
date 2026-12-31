'use client';

/**
 * @file src/components/admin/Articles/ArticleForm.jsx
 * @description فرم ایجاد/ویرایش مقاله – Client Component
 */

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Editor } from '@tinymce/tinymce-react';
import {
    CheckCircle2,
    XCircle,
    Info,
    Check,
    Save,
    Send,
    FileText,
    BookOpen,
    Image as ImageIcon,
    UploadCloud,
    FolderTree,
    Sparkles,
    X,
} from 'lucide-react';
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
function MultiSelect({ label, options, selectedIds, onChange, required, placeholder }) {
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
                {label}
                {required && <span className={styles.required}>*</span>}
            </label>
            <div className={styles.multiSelect}>
                {selectedItems.length > 0 && (
                    <div className={styles.multiSelect__list}>
                        {selectedItems.map((item) => (
                            <span key={item.documentId} className={styles.multiSelect__tag}>
                                {item.title || item.name}
                                <button
                                    type="button"
                                    onClick={() => toggleOption(item.documentId)}
                                    aria-label="حذف"
                                >
                                    ×
                                </button>
                            </span>
                        ))}
                    </div>
                )}

                {options.length > 0 ? (
                    <div
                        className={styles.multiSelect__options}
                        style={{ marginTop: selectedItems.length ? '0.45rem' : 0 }}
                    >
                        {options.map((opt) => {
                            const isSelected = selectedIds.includes(opt.documentId);
                            return (
                                <button
                                    key={opt.documentId}
                                    type="button"
                                    className={`${styles.multiSelect__option} ${isSelected ? styles['multiSelect__option--selected'] : ''}`}
                                    onClick={() => toggleOption(opt.documentId)}
                                >
                                    {isSelected && <Check size={14} aria-hidden="true" />} {opt.title || opt.name}
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <p className={styles.hint}>{placeholder || 'داده‌ای برای انتخاب وجود ندارد.'}</p>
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
            <div className={styles.formWrapper}>
                <form className={styles.formStack} onSubmit={(e) => e.preventDefault()} noValidate>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۱: اطلاعات اصلی مقاله
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <FileText size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>اطلاعات اصلی مقاله</h2>
                                <p className={styles.sectionSubtitle}>عنوان، نشانی اینترنتی (Slug) و خلاصه نمایش داده‌شده در کارت مقاله</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* Title */}
                            <div className={styles.field}>
                                <label htmlFor="title">
                                    عنوان مقاله <span className={styles.required}>*</span>
                                </label>
                                <input
                                    id="title"
                                    className={styles.input}
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="مثلا: راهنمای خرید قهوه"
                                    disabled={isSaving}
                                />
                            </div>

                            {/* Slug */}
                            <div className={styles.field}>
                                <label htmlFor="slug">
                                    اسلاگ (آدرس URL) <span className={styles.required}>*</span>
                                </label>
                                <input
                                    id="slug"
                                    className={styles.input}
                                    value={slug}
                                    onChange={(e) => setSlug(e.target.value)}
                                    placeholder="مثلا: coffee-buying-guide"
                                    dir="ltr"
                                    disabled={isSaving}
                                />
                                <span className={styles.hint}>
                                    باید یکتای انگلیسی/انگلیسی-فارسی بدون خط فاصله اضافه باشد.
                                </span>
                            </div>

                            {/* Excerpt */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label htmlFor="excerpt">خلاصه (Excerpt)</label>
                                <textarea
                                    id="excerpt"
                                    className={`${styles.textarea} ${styles['textarea--compact']}`}
                                    value={excerpt}
                                    onChange={(e) => setExcerpt(e.target.value)}
                                    placeholder="توضیح کوتاه در مورد مقاله..."
                                    rows={2}
                                    disabled={isSaving}
                                />
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۲: محتوای مقاله
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <BookOpen size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>محتوای مقاله</h2>
                                <p className={styles.sectionSubtitle}>متن کامل و قالب‌بندی‌شده مقاله با ویرایشگر بصری</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* Content (TinyMCE) */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label>متن کامل مقاله</label>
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
                                    <div className={styles.editorPlaceholder}>
                                        در حال بارگذاری ویرایشگر...
                                    </div>
                                )}
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۳: تصویر کاور
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <ImageIcon size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>تصویر کاور</h2>
                                <p className={styles.sectionSubtitle}>تصویر شاخص مقاله برای نمایش در صفحه لیست و بالای مقاله</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* Cover Image Upload */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label className={styles.imageUploadZone}>
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={handleFileUpload}
                                        disabled={uploadingImage || isSaving}
                                    />
                                    <span className={styles.uploadIcon}>
                                        <UploadCloud size={26} aria-hidden="true" />
                                    </span>
                                    <p className={styles.uploadTitle}>
                                        {uploadingImage
                                            ? 'در حال آپلود تصویر، کمی صبر کنید...'
                                            : 'برای آپلود تصویر کاور جدید (یا تغییر) کلیک کنید یا فایل را اینجا رها کنید'}
                                    </p>
                                    <p className={styles.uploadHint}>فرمت‌های پشتیبانی‌شده: JPG, PNG, WebP</p>
                                </label>

                                {/* Cover image preview */}
                                {cover && (
                                    <div className={styles.imagePreviewGrid}>
                                        <div className={`${styles.imagePreviewItem} ${styles['imagePreviewItem--coverWide']}`}>
                                            <img
                                                src={cover.url ? (cover.url.startsWith('http') ? cover.url : `${STRAPI_URL}${cover.url}`) : ''}
                                                alt="پیش‌نمایش کاور مقاله"
                                            />
                                            <button
                                                type="button"
                                                className={styles.imagePreviewItem__remove}
                                                onClick={() => setCover(null)}
                                                title="حذف تصویر"
                                                aria-label="حذف تصویر"
                                                disabled={isSaving}
                                            >
                                                <X size={12} aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۴: دسته‌بندی و برچسب‌ها
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <FolderTree size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>دسته‌بندی و برچسب‌ها</h2>
                                <p className={styles.sectionSubtitle}>طبقه‌بندی مقاله برای نمایش در دسته‌ها و جستجوی سایت</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* Categories */}
                            <MultiSelect
                                label="دسته‌بندی‌ها (Categories)"
                                options={availableCategories}
                                selectedIds={selectedCategories}
                                onChange={setSelectedCategories}
                                placeholder="هیچ دسته‌بندی‌ای وجود ندارد."
                            />

                            {/* Tags */}
                            <MultiSelect
                                label="برچسب‌ها (Tags)"
                                options={availableTags}
                                selectedIds={selectedTags}
                                onChange={setSelectedTags}
                                placeholder="هیچ برچسبی وجود ندارد."
                            />
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۵: پیشنهاد ویژه و محصولات مرتبط (CTA)
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <Sparkles size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>پیشنهاد ویژه و محصولات مرتبط (CTA)</h2>
                                <p className={styles.sectionSubtitle}>انتخاب دوره یا محصول پیشنهادی برای نمایش در انتهای مقاله</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* Enable CTA Switch */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label
                                    htmlFor="enableCta"
                                    className={`${styles.toggleRow} ${styles['toggleRow--accent']} ${isSaving ? styles['toggleRow--disabled'] : ''}`}
                                >
                                    <input
                                        id="enableCta"
                                        type="checkbox"
                                        className={styles.toggleInput}
                                        checked={enableCta}
                                        onChange={(e) => !isSaving && setEnableCta(e.target.checked)}
                                        disabled={isSaving}
                                    />
                                    <span className={styles.toggleTrack} />
                                    <span className={styles.toggleLabelText}>
                                        <Sparkles size={15} aria-hidden="true" />
                                        نمایش بنر پیشنهاد ویژه دوره آموزشی یا محصول در انتهای مقاله
                                    </span>
                                </label>
                            </div>

                            {/* Featured Course & Product Select */}
                            {enableCta && (
                                <>
                                    <div className={styles.field}>
                                        <label htmlFor="featuredCourse">انتخاب دوره آموزشی مرتبط</label>
                                        <select
                                            id="featuredCourse"
                                            className={styles.select}
                                            value={selectedCourse}
                                            onChange={(e) => setSelectedCourse(e.target.value)}
                                            disabled={isSaving}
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
                                            className={styles.select}
                                            value={selectedProduct}
                                            onChange={(e) => setSelectedProduct(e.target.value)}
                                            disabled={isSaving}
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
                        </div>
                    </section>

                    {/* ── Actions ───────────────────────────────────────────────── */}
                    <div className={styles.formActions}>
                        <div className={styles.formActions__primary}>
                            <AdminButton
                                type="button"
                                variant="primary"
                                icon={Send}
                                loading={isSaving}
                                disabled={isSaving || uploadingImage}
                                onClick={(e) => handleSubmit(e, false)}
                            >
                                {isSaving ? 'در حال انتشار...' : 'ذخیره و انتشار'}
                            </AdminButton>

                            <AdminButton
                                type="button"
                                variant="secondary"
                                icon={Save}
                                disabled={isSaving || uploadingImage}
                                onClick={(e) => handleSubmit(e, true)}
                            >
                                ذخیره به عنوان پیش‌نویس
                            </AdminButton>
                        </div>

                        <div className={styles.formActions__danger}>
                            <AdminButton
                                type="button"
                                variant="danger"
                                onClick={() => router.back()}
                                disabled={isSaving}
                            >
                                انصراف و بازگشت
                            </AdminButton>
                        </div>
                    </div>
                </form>
            </div>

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
