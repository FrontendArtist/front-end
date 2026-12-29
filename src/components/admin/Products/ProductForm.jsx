'use client';

/**
 * @file src/components/admin/Products/ProductForm.jsx
 * @description فرم ایجاد / ویرایش محصول – Client Component
 *
 * ✅ ویژگی‌ها:
 *   - آپلود چند تصویر با پیش‌نمایش و امکان حذف هر تصویر
 *   - مالتی‌سلکت برای categories و tags
 *   - دو دکمه جداگانه: "ذخیره پیش‌نویس" و "انتشار"
 *   - پیش‌پر شدن فرم در حالت ویرایش
 *   - اعلان Toast
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
    CheckCircle2,
    XCircle,
    Info,
    Check,
    Tag,
    X,
    Trash2,
    Save,
    Send,
    Plus,
    Layers,
    Package,
    Truck,
    Image as ImageIcon,
    UploadCloud,
    FileText,
    Sparkles,
    FolderTree,
    MessageSquare,
    Star,
    ArrowUp,
    Crop,
    RotateCcw,
} from 'lucide-react';
import AdminButton from '../Shared/AdminButton';
import AdminBadge from '../Shared/AdminBadge';
import CoverCropModal from './CoverCropModal';
import { uploadMedia } from '@/lib/client/admin/mediaClient';
import { createProduct, updateProduct, deleteProduct } from '@/lib/client/admin/productsClient';
import {
    compressImageFile,
    formatFileSize,
} from '@/lib/client/imageCompressor';
import {
    normalizeCoverCrop,
    isCoverCropApplicable,
    getCoverCropCanvasStyle,
} from '@/lib/coverCrop';
import { STRAPI_API_URL } from '@/lib/api';
import styles from './Products.module.scss';

const STRAPI_URL = STRAPI_API_URL;

// ─────────────────────────────────────────────────────────────────────────────
// Toast hook
// ─────────────────────────────────────────────────────────────────────────────

function useToast() {
    const [toasts, setToasts] = useState([]);
    const addToast = useCallback((message, type = 'success') => {
        const id = Date.now();
        setToasts((prev) => [...prev, { id, message, type }]);
        setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
    }, []);
    return { toasts, addToast };
}

const TOAST_ICONS = {
    success: <CheckCircle2 size={16} aria-hidden="true" />,
    error: <XCircle size={16} aria-hidden="true" />,
    info: <Info size={16} aria-hidden="true" />,
};

// ─────────────────────────────────────────────────────────────────────────────
// MultiSelect sub-component
// ─────────────────────────────────────────────────────────────────────────────

function MultiSelect({ options, selected, onChange, placeholder }) {
    const toggle = (item) => {
        const exists = selected.find((s) => s.documentId === item.documentId);
        if (exists) {
            onChange(selected.filter((s) => s.documentId !== item.documentId));
        } else {
            onChange([...selected, item]);
        }
    };

    const remove = (documentId) => {
        onChange(selected.filter((s) => s.documentId !== documentId));
    };

    const isSelected = (item) => selected.some((s) => s.documentId === item.documentId);

    return (
        <div>
            {/* Selected tags */}
            {selected.length > 0 && (
                <div className={styles.multiSelect__list}>
                    {selected.map((item) => (
                        <span key={item.documentId} className={styles.multiSelect__tag}>
                            {item.name || item.title}
                            <button type="button" onClick={() => remove(item.documentId)} aria-label="حذف">
                                ×
                            </button>
                        </span>
                    ))}
                </div>
            )}

            {/* Options */}
            {options.length > 0 ? (
                <div className={styles.multiSelect__options} style={{ marginTop: selected.length ? '0.5rem' : 0 }}>
                    {options.map((item) => (
                        <button
                            key={item.documentId}
                            type="button"
                            className={`${styles.multiSelect__option} ${isSelected(item) ? styles['multiSelect__option--selected'] : ''}`}
                            onClick={() => toggle(item)}
                        >
                            {isSelected(item) && <Check size={14} aria-hidden="true" />} {item.name || item.title}
                        </button>
                    ))}
                </div>
            ) : (
                <p className={styles.hint}>{placeholder || 'داده‌ای برای انتخاب وجود ندارد.'}</p>
            )}
        </div>
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// ProductForm
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {{ product?: object, categories?: object[], tags?: object[] }} props
 *  - product: اگر وجود داشته باشد، فرم در حالت ویرایش است.
 *  - categories: لیست دسته‌بندی‌ها از Strapi
 *  - tags: لیست تگ‌ها از Strapi
 */
const POSTEX_BOX_OPTIONS = [
    'box1: پاکت نامه A5 (22×11×2)',
    'box2: پاکت نامه A4 (31×22×2)',
    'box3: پاکت نامه A3 (45×30×2)',
    'box4: جعبه سایز 1 (10×10×15)',
    'box5: جعبه سایز 2 (15×10×20)',
    'box6: جعبه سایز 3 (20×15×20)',
    'box7: جعبه سایز 4 (20×20×30)',
    'box8: جعبه سایز 5 (25×25×35)',
    'box9: جعبه سایز 6 (25×20×45)',
    'box10: جعبه سایز 7 (30×25×40)',
    'box11: جعبه سایز 8 (40×30×45)',
    'box12: جعبه سایز 9 (45×35×50)',
];

function createEmptyVariant(isDefault = false) {
    return {
        id: undefined,
        integrationId: '',
        title: '',
        sku: '',
        price: '',
        purchasePrice: '',
        weight: '',
        boxTypeId: '',
        stock: '0',
        isAvailable: true,
        isDefault,
    };
}

function toLatinDigits(value) {
    return String(value ?? '')
        .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
        .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
}

function formatPriceInput(value) {
    if (value === '' || value == null) return '';
    const raw = toLatinDigits(value).replace(/,/g, '').trim();
    if (raw === '') return '';
    const [intPart, decPart] = raw.split('.');
    const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
}

function parsePriceInput(value) {
    return toLatinDigits(value).replace(/\D/g, '');
}

export default function ProductForm({ product = null, categories = [], tags = [], shippingOrigins = [] }) {
    const router = useRouter();
    const { toasts, addToast } = useToast();
    const fileInputRef = useRef(null);
    const isEdit = !!product;

    // ── Form fields state ────────────────────────────────────────────────────
    const [title, setTitle] = useState(product?.title || '');
    const [slug, setSlug] = useState(product?.slug || '');
    const [price, setPrice] = useState(product?.price ?? '');
    const [purchasePrice, setPurchasePrice] = useState(product?.purchasePrice ?? '');
    const [weight, setWeight] = useState(product?.weight ?? '');
    const [boxTypeId, setBoxTypeId] = useState(product?.boxTypeId || '');
    const [isFragile, setIsFragile] = useState(Boolean(product?.isFragile));
    const [shippingOrigin, setShippingOrigin] = useState(product?.shippingOrigin?.documentId || '');
    const shippingRegions = (() => {
        const byCode = new Map();
        for (const origin of shippingOrigins) {
            const code = typeof origin?.regionCode === 'string' ? origin.regionCode.trim() : '';
            const label = typeof origin?.regionDisplayName === 'string' ? origin.regionDisplayName.trim() : code;
            if (code && !byCode.has(code)) {
                byCode.set(code, { code, label: label || code });
            }
        }
        return Array.from(byCode.values()).sort((a, b) => a.label.localeCompare(b.label, 'fa'));
    })();
    const [selectedRegion, setSelectedRegion] = useState(() => {
        const existingDocId = product?.shippingOrigin?.documentId || '';
        if (!existingDocId) return '';
        const matched = shippingOrigins.find((o) => o.documentId === existingDocId);
        return matched?.regionCode || '';
    });
    const hasRegionOptions = shippingRegions.length > 0;
    const filteredShippingOrigins = hasRegionOptions && selectedRegion
        ? shippingOrigins.filter(
            (origin) => origin.regionCode === selectedRegion || origin.documentId === shippingOrigin
        )
        : shippingOrigins;
    const handleRegionChange = (nextRegion) => {
        setSelectedRegion(nextRegion);
        if (!nextRegion || !shippingOrigin) return;
        const currentOrigin = shippingOrigins.find((o) => o.documentId === shippingOrigin);
        if (currentOrigin && currentOrigin.regionCode !== nextRegion) {
            setShippingOrigin('');
        }
    };
    const [hasVariants, setHasVariants] = useState(Boolean(product?.hasVariants));
    const [variantOptionLabel, setVariantOptionLabel] = useState(product?.variantOptionLabel || '');
    const [variants, setVariants] = useState(() => {
        if (!Array.isArray(product?.variants) || product.variants.length === 0) return [];
        return product.variants.map((v, idx) => ({
            id: v.id,
            integrationId: v.integrationId || '',
            title: v.title || '',
            sku: v.sku || '',
            price: v.price ?? '',
            purchasePrice: v.purchasePrice ?? '',
            weight: v.weight ?? '',
            boxTypeId: v.boxTypeId || '',
            stock: v.stock ?? 0,
            isAvailable: v.isAvailable !== false,
            isDefault: Boolean(v.isDefault || idx === 0 && !product.variants.some((x) => x.isDefault)),
        }));
    });
    const [discountPercent, setDiscountPercent] = useState(product?.discountPercent ?? '');
    const [discountUntil, setDiscountUntil] = useState(() => {
        if (!product?.discountUntil) return '';
        try {
            const d = new Date(product.discountUntil);
            const offset = d.getTimezoneOffset() * 60000;
            return new Date(d.getTime() - offset).toISOString().slice(0, 16);
        } catch {
            return '';
        }
    });

    const setQuickDays = (days) => {
        const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
        const offset = d.getTimezoneOffset() * 60000;
        setDiscountUntil(new Date(d.getTime() - offset).toISOString().slice(0, 16));
    };

    const [stock, setStock] = useState(product?.stock ?? '');
    const [displayOrder, setDisplayOrder] = useState(product?.displayOrder ?? '');
    const [isAvailable, setIsAvailable] = useState(product?.isAvailable ?? true);
    const [shortDescription, setShortDescription] = useState(product?.shortDescription || '');
    const [specifications, setSpecifications] = useState(() =>
        Array.isArray(product?.specifications) ? product.specifications : []
    );
    const [description, setDescription] = useState(() => {
        // Strapi Blocks field is an array of block objects.
        // Extract all text from all paragraphs so the textarea is fully pre-filled.
        if (Array.isArray(product?.description)) {
            return product.description
                .map((block) =>
                    (block.children || [])
                        .map((child) => child.text || '')
                        .join('')
                )
                .filter(Boolean)
                .join('\n');
        }
        return product?.description || '';
    });
    const [selectedCategories, setSelectedCategories] = useState(
        (product?.categories || []).map((c) => ({
            documentId: c.documentId || String(c.id),
            name: c.name || c.title,
        }))
    );
    const [selectedTags, setSelectedTags] = useState(
        (product?.tags || []).map((t) => ({
            documentId: t.documentId || String(t.id),
            name: t.name || t.title,
        }))
    );

    // ── Specification Helpers ────────────────────────────────────────────────
    const addSpec = () => {
        setSpecifications((prev) => [...prev, { key: '', value: '' }]);
    };

    const updateSpec = (index, field, val) => {
        setSpecifications((prev) =>
            prev.map((item, i) => (i === index ? { ...item, [field]: val } : item))
        );
    };

    const removeSpec = (index) => {
        setSpecifications((prev) => prev.filter((_, i) => i !== index));
    };

    // ── Variant Helpers ──────────────────────────────────────────────────────
    const toggleHasVariants = (checked) => {
        setHasVariants(checked);
        if (checked && variants.length === 0) {
            setVariants([createEmptyVariant(true)]);
        }
    };

    const addVariant = () => {
        setVariants((prev) => [...prev, createEmptyVariant(prev.length === 0)]);
    };

    const updateVariant = (index, field, val) => {
        setVariants((prev) =>
            prev.map((item, i) => (i === index ? { ...item, [field]: val } : item))
        );
    };

    const setDefaultVariant = (index) => {
        setVariants((prev) =>
            prev.map((item, i) => ({ ...item, isDefault: i === index }))
        );
    };

    const removeVariant = (index) => {
        setVariants((prev) => {
            const next = prev.filter((_, i) => i !== index);
            if (next.length > 0 && !next.some((v) => v.isDefault)) {
                next[0] = { ...next[0], isDefault: true };
            }
            return next;
        });
    };

    // ── Images state (unified ordered list: index 0 is always the cover image) ─
    const [galleryImages, setGalleryImages] = useState(() =>
        (product?.images || []).map((img) => {
            const key = `existing:${img.documentId || img.id}`;
            return {
                kind: 'existing',
                key,
                id: img.id,
                documentId: img.documentId,
                url: img.url?.startsWith('http') ? img.url : `${STRAPI_URL}${img.url}`,
                name: img.name,
            };
        })
    );
    const [isDragging, setIsDragging] = useState(false);

    // ── Client-side WebP compression state (single high-quality WebP mode) ────
    const [compressImages, setCompressImages] = useState(true);
    const [compressingCount, setCompressingCount] = useState(0);
    const newFileIdRef = useRef(0);

    // ── Non-destructive 16:9 cover crop state ─────────────────────────────────
    const [coverCrop, setCoverCrop] = useState(() => {
        const firstExistingId = product?.images?.[0]?.id ?? null;
        if (firstExistingId != null && isCoverCropApplicable(product?.coverCrop, firstExistingId)) {
            return normalizeCoverCrop(product.coverCrop);
        }
        return null;
    });
    const [isCropModalOpen, setIsCropModalOpen] = useState(false);

    const activeCover = galleryImages.length > 0
        ? {
            key: galleryImages[0].key,
            url: galleryImages[0].kind === 'existing' ? galleryImages[0].url : galleryImages[0].preview,
            imageId: galleryImages[0].kind === 'existing' ? (galleryImages[0].id ?? null) : null,
        }
        : null;
    const activeCoverKey = activeCover?.key ?? null;
    const prevCoverKeyRef = useRef(activeCoverKey);

    useEffect(() => {
        if (prevCoverKeyRef.current !== activeCoverKey) {
            prevCoverKeyRef.current = activeCoverKey;
            setCoverCrop(null);
            setIsCropModalOpen(false);
        }
    }, [activeCoverKey]);

    // ── Loading state ─────────────────────────────────────────────────────────
    const [saving, setSaving] = useState(false);

    // ── Auto-slug from title (only in create mode) ───────────────────────────
    useEffect(() => {
        if (!isEdit && title) {
            const generated = title
                .trim()
                .toLowerCase()
                .replace(/[\s_]+/g, '-')
                .replace(/[^a-z0-9\u0600-\u06FF-]/g, '')
                .replace(/-+/g, '-');
            setSlug(generated);
        }
    }, [title, isEdit]);

    // ── File handling ─────────────────────────────────────────────────────────
    const addFiles = useCallback((files) => {
        const validFiles = Array.from(files).filter((f) =>
            f.type.startsWith('image/')
        );
        if (validFiles.length === 0) return;

        setCompressingCount((c) => c + validFiles.length);

        validFiles.forEach((originalFile) => {
            const localId = `nf-${++newFileIdRef.current}`;
            const previewPromise = new Promise((resolve) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve(e.target?.result || '');
                reader.onerror = () => resolve('');
                reader.readAsDataURL(originalFile);
            });
            const compressPromise = compressImageFile(originalFile, {
                enabled: true,
                preset: 'high',
            });

            Promise.all([previewPromise, compressPromise])
                .then(([preview, res]) => {
                    setGalleryImages((prev) => [
                        ...prev,
                        {
                            kind: 'new',
                            key: `new:${localId}`,
                            localId,
                            originalFile,
                            compressedFile: res.file,
                            preview,
                            originalSize: res.originalSize,
                            compressedSize: res.compressedSize,
                            wasCompressed: res.wasCompressed,
                        },
                    ]);
                })
                .finally(() => {
                    setCompressingCount((c) => Math.max(0, c - 1));
                });
        });
    }, []);

    const handleFileChange = (e) => addFiles(e.target.files);

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        addFiles(e.dataTransfer.files);
    };

    const removeGalleryImage = (itemKey) => {
        setGalleryImages((prev) => prev.filter((item) => item.key !== itemKey));
    };

    const selectCoverImage = (index) => {
        if (index <= 0) return;
        setGalleryImages((prev) => {
            const target = prev[index];
            if (!target) return prev;
            return [target, ...prev.filter((_, i) => i !== index)];
        });
    };

    // ── Upload images to Strapi ───────────────────────────────────────────────
    async function uploadImages(items) {
        if (!items.length) return [];
        const formData = new FormData();
        formData.append('path', 'media/products');
        items.forEach((item) => {
            const selectedFile = compressImages
                ? (item.compressedFile || item.originalFile)
                : item.originalFile;
            formData.append('files', selectedFile);
        });

        const data = await uploadMedia(formData);
        // Return array of ids
        return Array.isArray(data) ? data.map((f) => f.id) : [];
    }

    // ── Save / Publish ────────────────────────────────────────────────────────
    async function handleSubmit(publish) {
        if (!title.trim()) {
            addToast('عنوان محصول الزامی است', 'error');
            return;
        }
        if (!slug.trim()) {
            addToast('اسلاگ محصول الزامی است', 'error');
            return;
        }
        if (galleryImages.length === 0) {
            addToast('حداقل یک تصویر الزامی است', 'error');
            return;
        }
        if (publish && !shippingOrigin) {
            addToast('مبدأ ارسال (انبار) جهت انتشار الزامی است', 'error');
            return;
        }
        if (hasVariants) {
            if (variants.length === 0) {
                addToast('برای محصول چندگزینه‌ای حداقل یک تنوع اضافه کنید', 'error');
                return;
            }
            for (let i = 0; i < variants.length; i += 1) {
                const v = variants[i];
                if (!String(v.title || '').trim()) {
                    addToast(`عنوان تنوع ردیف ${i + 1} الزامی است`, 'error');
                    return;
                }
                if (v.price === '' || !Number.isFinite(Number(v.price)) || Number(v.price) <= 0 || !Number.isInteger(Number(v.price))) {
                    addToast(`قیمت فروش تنوع «${v.title}» باید عدد صحیح و بیشتر از صفر (نور) باشد`, 'error');
                    return;
                }
                if (v.weight === '' || Number(v.weight) <= 0) {
                    addToast(`وزن (گرم) تنوع «${v.title}» باید بیشتر از صفر باشد`, 'error');
                    return;
                }
                if (v.purchasePrice === '' || v.purchasePrice == null) {
                    addToast(`قیمت خرید (ریال) تنوع «${v.title}» الزامی است`, 'error');
                    return;
                }
                if (!Number.isFinite(Number(v.purchasePrice)) || Number(v.purchasePrice) < 0) {
                    addToast(`قیمت خرید (ریال) تنوع «${v.title}» نمی‌تواند منفی باشد`, 'error');
                    return;
                }
                if (publish && !v.boxTypeId && !boxTypeId) {
                    addToast(`سایز جعبه پستی برای تنوع «${v.title}» (یا جعبه پیش‌فرض محصول) جهت انتشار الزامی است`, 'error');
                    return;
                }
            }
        } else {
            if (purchasePrice === '' || purchasePrice == null) {
                addToast('قیمت خرید / تأمین (ریال) الزامی است', 'error');
                return;
            }
            if (!Number.isFinite(Number(purchasePrice)) || Number(purchasePrice) < 0) {
                addToast('قیمت خرید (ریال) نمی‌تواند منفی باشد', 'error');
                return;
            }
            if (publish) {
                if (price === '' || !Number.isFinite(Number(price)) || Number(price) <= 0) {
                    addToast('قیمت فروش (نور) جهت انتشار باید بیشتر از صفر باشد', 'error');
                    return;
                }
                if (weight === '' || !Number.isFinite(Number(weight)) || Number(weight) <= 0) {
                    addToast('وزن کالا (گرم) جهت انتشار باید بیشتر از صفر باشد', 'error');
                    return;
                }
                if (!boxTypeId) {
                    addToast('سایز جعبه پستی جهت انتشار الزامی است', 'error');
                    return;
                }
            }
        }

        setSaving(true);
        try {
            // 1. Upload new images in their current gallery order
            const pendingNewItems = galleryImages.filter((item) => item.kind === 'new');
            let uploadedIds = [];
            if (pendingNewItems.length > 0) {
                addToast('در حال آپلود تصاویر...', 'info');
                uploadedIds = await uploadImages(pendingNewItems);
            }

            // 2. Combine image ids preserving exact gallery order (index 0 = cover)
            let uploadCursor = 0;
            const allImageIds = galleryImages
                .map((item) => {
                    if (item.kind === 'existing') return item.id;
                    const uploadedId = uploadedIds[uploadCursor++];
                    return uploadedId ?? null;
                })
                .filter(Boolean);
            const finalCoverCrop = coverCrop
                ? {
                    x: coverCrop.x,
                    y: coverCrop.y,
                    width: coverCrop.width,
                    height: coverCrop.height,
                    imageId: allImageIds[0] ?? null,
                }
                : null;

            // 3. Build payload
            // ⚠️ Strapi Blocks field requires a specific array-of-objects format.
            // Sending a plain string is silently ignored by Strapi – always convert.
            const descriptionBlocks = description.trim()
                ? description
                    .split('\n')
                    .filter((line) => line.trim() !== '')
                    .map((line) => ({
                        type: 'paragraph',
                        children: [{ type: 'text', text: line }],
                    }))
                : [];

            // Filter out empty specifications
            const cleanSpecs = specifications
                .filter((s) => s.key?.trim() || s.value?.trim())
                .map((s) => ({ key: (s.key || '').trim(), value: (s.value || '').trim() }));

            const numPrice = price !== '' ? Number(price) : null;
            const numDiscount = discountPercent !== '' ? Math.min(100, Math.max(0, Number(discountPercent))) : 0;
            const resolvedDiscountUntil = discountUntil ? new Date(discountUntil).toISOString() : null;

            const cleanVariants = hasVariants
                ? variants.map((v) => ({
                    ...(!v.integrationId && v.id != null ? { id: v.id } : {}),
                    ...(v.integrationId ? { integrationId: v.integrationId } : {}),
                    title: String(v.title || '').trim(),
                    sku: String(v.sku || '').trim() || null,
                    price: Number(v.price),
                    ...(v.purchasePrice !== '' && v.purchasePrice != null
                        ? { purchasePrice: Number(v.purchasePrice), purchasePriceCurrency: 'IRR' }
                        : {}),
                    weight: Number(v.weight),
                    boxTypeId: v.boxTypeId || null,
                    stock: v.stock !== '' && v.stock != null ? Math.max(0, Math.trunc(Number(v.stock))) : 0,
                    isAvailable: v.isAvailable !== false,
                    isDefault: Boolean(v.isDefault),
                }))
                : [];

            const payload = {
                title: title.trim(),
                slug: slug.trim(),
                ...(!hasVariants ? {
                    price: numPrice,
                    ...(purchasePrice !== '' && purchasePrice != null
                        ? { purchasePrice: Number(purchasePrice), purchasePriceCurrency: 'IRR' }
                        : {}),
                    ...(weight !== '' && weight != null ? { weight: Number(weight) } : {}),
                    stock: stock !== '' ? Number(stock) : null,
                } : {}),
                ...(boxTypeId ? { boxTypeId } : { boxTypeId: null }),
                isFragile,
                shippingOrigin: shippingOrigin || null,
                hasVariants,
                variantOptionLabel: hasVariants ? (variantOptionLabel.trim() || null) : null,
                ...(hasVariants ? { variants: cleanVariants } : {}),
                discountPercent: numDiscount,
                discountUntil: resolvedDiscountUntil,
                displayOrder: displayOrder !== '' && displayOrder != null ? Number(displayOrder) : null,
                isAvailable,
                shortDescription: shortDescription.trim() || null,
                specifications: cleanSpecs,
                description: descriptionBlocks,
                images: allImageIds,
                coverCrop: finalCoverCrop,
                categories: selectedCategories.map((c) => c.documentId),
                tags: selectedTags.map((t) => t.documentId),
                publishedAt: publish ? new Date().toISOString() : null,
            };

            // 4. Send to API route
            if (isEdit) {
                await updateProduct(product.documentId, payload);
            } else {
                await createProduct(payload);
            }

            addToast(
                publish
                    ? `محصول با موفقیت ${isEdit ? 'بروز شد و' : ''} منتشر شد`
                    : `پیش‌نویس با موفقیت ${isEdit ? 'بروز شد' : 'ذخیره شد'}`,
                'success'
            );

            // ⚡ router.refresh() پیش از push باعث می‌شود Next.js Router Cache پاک شود
            // و صفحه لیست محصولات داده جدید را از سرور بخواند (نه نسخه کش‌شده)
            router.refresh();
            setTimeout(() => router.push('/admin/products'), 1500);
        } catch (err) {
            addToast(err.message || 'خطای ناشناخته', 'error');
        } finally {
            setSaving(false);
        }
    }

    // ── Delete (edit mode) ────────────────────────────────────────────────────
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);

    async function handleDelete() {
        setDeleting(true);
        try {
            await deleteProduct(product.documentId);
            addToast('محصول حذف شد', 'success');
            setTimeout(() => router.push('/admin/products'), 1500);
        } catch (err) {
            addToast(err.message, 'error');
            setDeleting(false);
            setConfirmDelete(false);
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Render
    // ─────────────────────────────────────────────────────────────────────────

    const previewBasePrice = hasVariants
        ? (() => {
            const prices = variants
                .filter((v) => v.isAvailable !== false)
                .map((v) => Number(v.price))
                .filter((n) => Number.isFinite(n) && n > 0);
            return prices.length > 0 ? Math.min(...prices) : 0;
        })()
        : (Number(price) > 0 ? Number(price) : 0);

    const productComments = Array.isArray(product?.comments) ? product.comments : [];
    const approvedCommentsCount = productComments.filter((c) => c.isApproved).length;
    const pendingCommentsCount = productComments.length - approvedCommentsCount;

    const pendingNewImages = galleryImages.filter((item) => item.kind === 'new');
    const totalOriginalBytes = pendingNewImages.reduce((sum, nf) => sum + (nf.originalSize || 0), 0);
    const totalCompressedBytes = compressImages
        ? pendingNewImages.reduce((sum, nf) => sum + (nf.compressedSize ?? nf.originalSize ?? 0), 0)
        : totalOriginalBytes;
    const totalSavedBytes = Math.max(0, totalOriginalBytes - totalCompressedBytes);
    const savedPercent = totalOriginalBytes > 0 ? Math.round((totalSavedBytes / totalOriginalBytes) * 100) : 0;
    const coverCropPreviewStyle = coverCrop ? getCoverCropCanvasStyle(coverCrop, null) : null;
    const isBusy = saving || compressingCount > 0;

    return (
        <>
            <div className={styles.formWrapper}>
                <form className={styles.formStack} onSubmit={(e) => e.preventDefault()} noValidate>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۱: اطلاعات اصلی و وضعیت نمایش
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <Package size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>اطلاعات اصلی محصول</h2>
                                <p className={styles.sectionSubtitle}>عنوان، نشانی اینترنتی (Slug)، وضعیت فروش و معرفی کوتاه</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* ── عنوان ─────────────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="pf-title">
                                    عنوان محصول <span className={styles.required}>*</span>
                                </label>
                                <input
                                    id="pf-title"
                                    type="text"
                                    className={styles.input}
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="مثال: پنیر محلی تازه"
                                    disabled={saving}
                                    required
                                />
                            </div>

                            {/* ── اسلاگ ────────────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="pf-slug">
                                    اسلاگ (Slug) <span className={styles.required}>*</span>
                                </label>
                                <input
                                    id="pf-slug"
                                    type="text"
                                    className={styles.input}
                                    value={slug}
                                    onChange={(e) => setSlug(e.target.value)}
                                    placeholder="local-cheese"
                                    dir="ltr"
                                    disabled={saving}
                                />
                                <span className={styles.hint}>
                                    نشانی منحصربه‌فرد محصول با حروف کوچک لاتین یا فارسی.
                                </span>
                            </div>

                            {/* ── توضیح کوتاه ─────────────────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label htmlFor="pf-shortDesc">توضیح کوتاه (زیر عنوان در صفحه محصول)</label>
                                <textarea
                                    id="pf-shortDesc"
                                    className={`${styles.textarea} ${styles['textarea--compact']}`}
                                    value={shortDescription}
                                    onChange={(e) => setShortDescription(e.target.value)}
                                    placeholder="خلاصه ۱ الی ۲ جمله‌ای برای نمایش در بالای صفحه محصول..."
                                    disabled={saving}
                                    rows={2}
                                />
                            </div>

                            {/* ── رتبه نمایش در فروشگاه ─────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="pf-display-order">رتبه نمایش (۱ تا X)</label>
                                <input
                                    id="pf-display-order"
                                    type="number"
                                    min="1"
                                    step="1"
                                    className={styles.input}
                                    value={displayOrder}
                                    onChange={(e) => setDisplayOrder(e.target.value)}
                                    placeholder="مثلاً: 1 (اختیاری)"
                                    dir="ltr"
                                    disabled={saving}
                                />
                                <span className={styles.hint}>
                                    عدد کوچک‌تر یعنی نمایش زودتر در سورت «پیشنهادی». خالی = انتهای لیست پیشنهادی.
                                </span>
                            </div>

                            {/* ── در دسترس بودن ────────────────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label
                                    htmlFor="pf-available"
                                    className={`${styles.toggleRow} ${saving ? styles['toggleRow--disabled'] : ''}`}
                                >
                                    <input
                                        type="checkbox"
                                        className={styles.toggleInput}
                                        id="pf-available"
                                        checked={isAvailable}
                                        onChange={(e) => !saving && setIsAvailable(e.target.checked)}
                                        disabled={saving}
                                    />
                                    <span className={styles.toggleTrack} />
                                    <span className={styles.toggleLabelText}>
                                        {isAvailable ? <CheckCircle2 size={15} aria-hidden="true" /> : <XCircle size={15} aria-hidden="true" />}
                                        {isAvailable ? 'محصول در دسترس و قابل فروش است' : 'محصول به‌صورت موقت ناموجود است'}
                                    </span>
                                </label>
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۲: قیمت‌گذاری، موجودی، تنوع‌ها و تخفیف
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <Layers size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>قیمت‌گذاری، موجودی و تنوع‌ها</h2>
                                <p className={styles.sectionSubtitle}>قیمت فروش به نور، قیمت خرید (تأمین) به ریال، موجودی و تخفیف مشترک</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* ── تاگل چندگزینه‌ای ──────────────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label
                                    htmlFor="pf-has-variants"
                                    className={`${styles.toggleRow} ${styles['toggleRow--accent']} ${saving ? styles['toggleRow--disabled'] : ''}`}
                                >
                                    <input
                                        type="checkbox"
                                        className={styles.toggleInput}
                                        id="pf-has-variants"
                                        checked={hasVariants}
                                        onChange={(e) => !saving && toggleHasVariants(e.target.checked)}
                                        disabled={saving}
                                    />
                                    <span className={styles.toggleTrack} />
                                    <span className={styles.toggleLabelText}>
                                        <Layers size={15} aria-hidden="true" />
                                        این محصول دارای تنوع / بسته‌بندی با قیمت‌های مختلف است (مثلاً ۱ کیلویی، ۲ کیلویی)
                                    </span>
                                </label>
                            </div>

                            {hasVariants ? (
                                <div className={`${styles.field} ${styles['field--full']}`}>
                                    <div className={styles.variantsSection}>
                                        <div className={styles.field}>
                                            <label htmlFor="pf-variant-label">عنوان انتخاب‌گر تنوع در صفحه محصول</label>
                                            <input
                                                id="pf-variant-label"
                                                type="text"
                                                className={styles.input}
                                                value={variantOptionLabel}
                                                onChange={(e) => setVariantOptionLabel(e.target.value)}
                                                placeholder="مثلاً: وزن بسته‌بندی (پیش‌فرض: انتخاب گزینه)"
                                                disabled={saving}
                                            />
                                            <span className={styles.hint}>
                                                قیمت شروع و مجموع موجودی محصول به‌صورت خودکار از روی تنوع‌های فعال محاسبه می‌شوند.
                                            </span>
                                        </div>

                                        <div className={styles.variantsList}>
                                            {variants.map((variant, index) => (
                                                <div
                                                    key={variant.integrationId || `new-${index}`}
                                                    className={`${styles.variantCard} ${variant.isDefault ? styles['variantCard--default'] : ''}`}
                                                >
                                                    <div className={styles.variantCardHeader}>
                                                        <div className={styles.variantCardTitleGroup}>
                                                            <span className={styles.variantIndexBadge}>
                                                                گزینه {(index + 1).toLocaleString('fa-IR')}
                                                            </span>
                                                            <label className={styles.variantDefaultRadio}>
                                                                <input
                                                                    type="radio"
                                                                    name="default-product-variant"
                                                                    checked={Boolean(variant.isDefault)}
                                                                    onChange={() => setDefaultVariant(index)}
                                                                    disabled={saving}
                                                                />
                                                                <span>پیش‌فرض</span>
                                                            </label>
                                                        </div>
                                                        <div className={styles.variantCardHeaderActions}>
                                                            <label className={styles.variantAvailCheck}>
                                                                <input
                                                                    type="checkbox"
                                                                    checked={variant.isAvailable !== false}
                                                                    onChange={(e) => updateVariant(index, 'isAvailable', e.target.checked)}
                                                                    disabled={saving}
                                                                />
                                                                <span>فعال</span>
                                                            </label>
                                                            <button
                                                                type="button"
                                                                className={styles.btnRemoveSpec}
                                                                onClick={() => removeVariant(index)}
                                                                disabled={saving || variants.length <= 1}
                                                                title="حذف تنوع"
                                                                aria-label="حذف تنوع"
                                                            >
                                                                <X size={14} aria-hidden="true" />
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <div className={styles.variantCardGrid}>
                                                        <div className={styles.field}>
                                                            <label>عنوان گزینه <span className={styles.required}>*</span></label>
                                                            <input
                                                                type="text"
                                                                className={styles.input}
                                                                placeholder="مثلاً: ۱ کیلویی"
                                                                value={variant.title}
                                                                onChange={(e) => updateVariant(index, 'title', e.target.value)}
                                                                disabled={saving}
                                                            />
                                                        </div>
                                                        <div className={styles.field}>
                                                            <label>کد کالا (SKU)</label>
                                                            <input
                                                                type="text"
                                                                className={styles.input}
                                                                dir="ltr"
                                                                placeholder="اختیاری (مثلاً PRD-1KG)"
                                                                value={variant.sku || ''}
                                                                onChange={(e) => updateVariant(index, 'sku', e.target.value)}
                                                                disabled={saving}
                                                            />
                                                        </div>
                                                        <div className={styles.field}>
                                                            <label>موجودی (عدد)</label>
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                className={styles.input}
                                                                dir="ltr"
                                                                placeholder="0"
                                                                value={variant.stock}
                                                                onChange={(e) => updateVariant(index, 'stock', e.target.value)}
                                                                disabled={saving}
                                                            />
                                                        </div>
                                                        <div className={styles.field}>
                                                            <label>قیمت فروش (نور) <span className={styles.required}>*</span></label>
                                                            <input
                                                                type="text"
                                                                inputMode="numeric"
                                                                className={styles.input}
                                                                dir="ltr"
                                                                placeholder="0"
                                                                value={formatPriceInput(variant.price)}
                                                                onChange={(e) => updateVariant(index, 'price', parsePriceInput(e.target.value))}
                                                                disabled={saving}
                                                            />
                                                        </div>
                                                        <div className={styles.field}>
                                                            <label>قیمت خرید / تأمین (ریال) <span className={styles.required}>*</span></label>
                                                            <input
                                                                type="text"
                                                                inputMode="numeric"
                                                                className={styles.input}
                                                                dir="ltr"
                                                                placeholder="0"
                                                                value={formatPriceInput(variant.purchasePrice)}
                                                                onChange={(e) => updateVariant(index, 'purchasePrice', parsePriceInput(e.target.value))}
                                                                disabled={saving}
                                                            />
                                                        </div>
                                                        <div className={styles.field}>
                                                            <label>وزن (گرم) <span className={styles.required}>*</span></label>
                                                            <input
                                                                type="number"
                                                                min="1"
                                                                className={styles.input}
                                                                dir="ltr"
                                                                placeholder="1000"
                                                                value={variant.weight}
                                                                onChange={(e) => updateVariant(index, 'weight', e.target.value)}
                                                                disabled={saving}
                                                            />
                                                        </div>
                                                        <div className={styles.field}>
                                                            <label>جعبه پستکس (اختیاری)</label>
                                                            <select
                                                                className={styles.select}
                                                                value={variant.boxTypeId || ''}
                                                                onChange={(e) => updateVariant(index, 'boxTypeId', e.target.value)}
                                                                disabled={saving}
                                                            >
                                                                <option value="">ارث‌بری از جعبه پیش‌فرض محصول</option>
                                                                {POSTEX_BOX_OPTIONS.map((opt) => (
                                                                    <option key={opt} value={opt}>{opt}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        <button
                                            type="button"
                                            className={styles.btnAddSpec}
                                            onClick={addVariant}
                                            disabled={saving}
                                        >
                                            <Plus size={15} aria-hidden="true" />
                                            افزودن تنوع جدید
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    {/* ── قیمت فروش ────────────────────────────────── */}
                                    <div className={styles.field}>
                                        <label htmlFor="pf-price">
                                            قیمت فروش (نور) <span className={styles.required}>*</span>
                                        </label>
                                        <input
                                            id="pf-price"
                                            type="text"
                                            inputMode="numeric"
                                            className={styles.input}
                                            value={formatPriceInput(price)}
                                            onChange={(e) => setPrice(parsePriceInput(e.target.value))}
                                            placeholder="0"
                                            dir="ltr"
                                            disabled={saving}
                                        />
                                    </div>

                                    {/* ── قیمت خرید / تأمین ─────────────────────────── */}
                                    <div className={styles.field}>
                                        <label htmlFor="pf-purchase-price">
                                            قیمت خرید / تأمین (ریال) <span className={styles.required}>*</span>
                                        </label>
                                        <input
                                            id="pf-purchase-price"
                                            type="text"
                                            inputMode="numeric"
                                            className={styles.input}
                                            value={formatPriceInput(purchasePrice)}
                                            onChange={(e) => setPurchasePrice(parsePriceInput(e.target.value))}
                                            placeholder="0"
                                            dir="ltr"
                                            disabled={saving}
                                        />
                                    </div>

                                    {/* ── موجودی ───────────────────────────────────── */}
                                    <div className={`${styles.field} ${styles['field--full']}`}>
                                        <label htmlFor="pf-stock">موجودی انبار (عدد)</label>
                                        <input
                                            id="pf-stock"
                                            type="number"
                                            min="0"
                                            className={styles.input}
                                            value={stock}
                                            onChange={(e) => setStock(e.target.value)}
                                            placeholder="0"
                                            dir="ltr"
                                            disabled={saving}
                                        />
                                    </div>
                                </>
                            )}

                            {/* ── درصد تخفیف ─────────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="pf-discount">
                                    {hasVariants ? 'درصد تخفیف مشترک روی همه تنوع‌ها (٪)' : 'درصد تخفیف (٪)'}
                                </label>
                                <input
                                    id="pf-discount"
                                    type="number"
                                    min="0"
                                    max="100"
                                    className={styles.input}
                                    value={discountPercent}
                                    onChange={(e) => setDiscountPercent(e.target.value)}
                                    placeholder="مثلاً: 20"
                                    dir="ltr"
                                    disabled={saving}
                                />
                                <span className={styles.hint}>
                                    عددی بین ۰ تا ۱۰۰ درصد.
                                </span>
                            </div>

                            {/* ── مهلت تخفیف ───────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="pf-discount-until">مهلت زمان تخفیف (انقضا)</label>
                                <input
                                    id="pf-discount-until"
                                    type="datetime-local"
                                    className={styles.input}
                                    value={discountUntil}
                                    onChange={(e) => setDiscountUntil(e.target.value)}
                                    dir="ltr"
                                    disabled={saving}
                                />
                                <div className={styles.quickChips}>
                                    <button type="button" onClick={() => setQuickDays(3)} className={styles.quickChip}>+۳ روز</button>
                                    <button type="button" onClick={() => setQuickDays(5)} className={styles.quickChip}>+۵ روز</button>
                                    <button type="button" onClick={() => setQuickDays(7)} className={styles.quickChip}>+۷ روز</button>
                                    <button type="button" onClick={() => setQuickDays(30)} className={styles.quickChip}>+۱ ماه</button>
                                    {discountUntil && (
                                        <button
                                            type="button"
                                            onClick={() => setDiscountUntil('')}
                                            className={`${styles.quickChip} ${styles['quickChip--danger']}`}
                                        >
                                            پاک کردن
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* ── محاسبه زنده تخفیف ────────────────────────── */}
                            {previewBasePrice > 0 && Number(discountPercent) > 0 && (
                                <div className={`${styles.discountPreview} ${styles['field--full']}`}>
                                    <div className={styles.discountPreview__main}>
                                        <span className={styles.discountPreview__label}>
                                            <Tag size={14} aria-hidden="true" />
                                            {hasVariants ? 'شروع قیمت با تخفیف:' : 'قیمت نهایی با تخفیف:'}
                                        </span>
                                        <strong className={styles.discountPreview__price}>
                                            {Math.round(previewBasePrice * (1 - Number(discountPercent) / 100)).toLocaleString('fa-IR')} نور
                                        </strong>
                                    </div>
                                    <span className={styles.discountPreview__saving}>
                                        <Sparkles size={13} aria-hidden="true" />
                                        سود خریدار: {Math.round(previewBasePrice * (Number(discountPercent) / 100)).toLocaleString('fa-IR')} نور ({Number(discountPercent).toLocaleString('fa-IR')}٪)
                                    </span>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۳: ارسال، انبار و بسته‌بندی (پستکس)
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <Truck size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>ارسال، انبار و بسته‌بندی</h2>
                                <p className={styles.sectionSubtitle}>مبدأ ارسال (انبار)، وزن مرسوله، سایز جعبه پستکس و حساسیت شکستنی</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* ── منطقه ارسال (در صورت در دسترس بودن مرجع بای‌مانی) ── */}
                            {hasRegionOptions && (
                                <div className={styles.field}>
                                    <label htmlFor="pf-shipping-region">
                                        منطقه ارسال
                                    </label>
                                    <select
                                        id="pf-shipping-region"
                                        className={styles.select}
                                        value={selectedRegion}
                                        onChange={(e) => handleRegionChange(e.target.value)}
                                        disabled={saving}
                                    >
                                        <option value="">همه مناطق...</option>
                                        {shippingRegions.map((region) => (
                                            <option key={region.code} value={region.code}>
                                                {region.label}
                                            </option>
                                        ))}
                                    </select>
                                    <span className={styles.hint}>
                                        انتخاب منطقه فقط فهرست مبدأهای ارسال زیر را فیلتر می‌کند.
                                    </span>
                                </div>
                            )}

                            {/* ── مبدأ ارسال ───────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="pf-shipping-origin">
                                    مبدأ ارسال (انبار)
                                </label>
                                <select
                                    id="pf-shipping-origin"
                                    className={styles.select}
                                    value={shippingOrigin}
                                    onChange={(e) => setShippingOrigin(e.target.value)}
                                    disabled={saving || filteredShippingOrigins.length === 0}
                                >
                                    {filteredShippingOrigins.length === 0 ? (
                                        <option value="">مبدأ ارسال یافت نشد</option>
                                    ) : (
                                        <>
                                            <option value="">انتخاب مبدأ ارسال...</option>
                                            {filteredShippingOrigins.map((origin) => (
                                                <option key={origin.documentId} value={origin.documentId}>
                                                    {origin.displayName}
                                                    {origin.cityName && origin.cityName !== origin.displayName ? ` (${origin.cityName})` : ''}
                                                </option>
                                            ))}
                                        </>
                                    )}
                                </select>
                                <span className={styles.hint}>
                                    انتخاب مبدأ برای انتشار الزامی است؛ پیش‌نویس بدون مبدأ قابل ذخیره است.
                                </span>
                            </div>

                            {/* ── جعبه پستکس ───────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="pf-box-type">
                                    {hasVariants ? 'جعبه پیش‌فرض پستکس (برای تنوع‌ها)' : 'جعبه استاندارد پستکس'}
                                    {!hasVariants && <span className={styles.required}>*</span>}
                                </label>
                                <select
                                    id="pf-box-type"
                                    className={styles.select}
                                    value={boxTypeId}
                                    onChange={(e) => setBoxTypeId(e.target.value)}
                                    disabled={saving}
                                >
                                    <option value="">انتخاب سایز جعبه...</option>
                                    {POSTEX_BOX_OPTIONS.map((opt) => (
                                        <option key={opt} value={opt}>{opt}</option>
                                    ))}
                                </select>
                            </div>

                            {/* ── وزن (گرم) ────────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="pf-weight">
                                    وزن کالا (گرم) {!hasVariants && <span className={styles.required}>*</span>}
                                </label>
                                {hasVariants ? (
                                    <div className={styles.infoBox}>
                                        وزن هر گزینه در بخش تنوع‌ها تنظیم می‌شود و وزن تنوع پیش‌فرض به‌صورت خودکار برای محصول ثبت می‌گردد.
                                    </div>
                                ) : (
                                    <input
                                        id="pf-weight"
                                        type="number"
                                        min="1"
                                        className={styles.input}
                                        value={weight}
                                        onChange={(e) => setWeight(e.target.value)}
                                        placeholder="500"
                                        dir="ltr"
                                        disabled={saving}
                                    />
                                )}
                            </div>

                            {/* ── شکستنی ───────────────────────────────────── */}
                            <div className={styles.field}>
                                <label>بسته‌بندی شکستنی</label>
                                <label
                                    htmlFor="pf-fragile"
                                    className={`${styles.toggleRow} ${saving ? styles['toggleRow--disabled'] : ''}`}
                                >
                                    <input
                                        type="checkbox"
                                        className={styles.toggleInput}
                                        id="pf-fragile"
                                        checked={isFragile}
                                        onChange={(e) => !saving && setIsFragile(e.target.checked)}
                                        disabled={saving}
                                    />
                                    <span className={styles.toggleTrack} />
                                    <span className={styles.toggleLabelText}>
                                        {isFragile ? 'کالای شکستنی است' : 'عادی (غیرشکستنی)'}
                                    </span>
                                </label>
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۴: تصاویر و گالری محصول
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <ImageIcon size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>تصاویر و گالری محصول</h2>
                                <p className={styles.sectionSubtitle}>آپلود تصاویر محصول و تعیین تصویر اصلی (کاور)</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* ── آپلود تصاویر ─────────────────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label>
                                    تصاویر محصول <span className={styles.required}>*</span>
                                </label>

                                <div className={styles.compressionCard}>
                                    <label
                                        htmlFor="pf-compress-images"
                                        className={`${styles.toggleRow} ${styles['toggleRow--accent']} ${saving ? styles['toggleRow--disabled'] : ''}`}
                                    >
                                        <input
                                            type="checkbox"
                                            className={styles.toggleInput}
                                            id="pf-compress-images"
                                            checked={compressImages}
                                            onChange={(e) => !saving && setCompressImages(e.target.checked)}
                                            disabled={saving}
                                        />
                                        <span className={styles.toggleTrack} />
                                        <span className={styles.toggleLabelText}>
                                            <Sparkles size={15} aria-hidden="true" />
                                            کاهش حجم خودکار تصاویر قبل از آپلود (WebP با کیفیت بالا)
                                        </span>
                                    </label>

                                    <p className={styles.compressionHint}>
                                        تصاویر در مرورگر با حداکثر ابعاد ۱۲۰۰ پیکسل و کیفیت ۸۶٪ به WebP تبدیل می‌شوند (حجم بسیار کم بدون افت کیفیت محسوس و بدون فشار روی رم سرور).
                                    </p>
                                </div>

                                <div
                                    className={`${styles.imageUploadZone} ${isDragging ? styles['imageUploadZone--drag'] : ''}`}
                                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                                    onDragLeave={() => setIsDragging(false)}
                                    onDrop={handleDrop}
                                    onClick={() => !saving && fileInputRef.current?.click()}
                                >
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/*"
                                        multiple
                                        onChange={handleFileChange}
                                        disabled={saving}
                                    />
                                    <span className={styles.uploadIcon}>
                                        <UploadCloud size={26} aria-hidden="true" />
                                    </span>
                                    <p className={styles.uploadTitle}>برای آپلود کلیک کنید یا تصاویر را اینجا رها کنید</p>
                                    <p className={styles.uploadHint}>فرمت‌های پشتیبانی‌شده: JPG, PNG, WebP</p>
                                </div>

                                {pendingNewImages.length > 0 && (
                                    <div className={styles.compressionSummary}>
                                        {compressingCount > 0 ? (
                                            <span>در حال بهینه‌سازی {compressingCount.toLocaleString('fa-IR')} تصویر...</span>
                                        ) : compressImages && totalSavedBytes > 0 ? (
                                            <span>
                                                حجم تصاویر جدید:{' '}
                                                <strong dir="ltr">{formatFileSize(totalOriginalBytes)}</strong>
                                                {' ← '}
                                                <strong dir="ltr">{formatFileSize(totalCompressedBytes)}</strong>
                                                {' '}
                                                <span className={styles.compressionSavingsBadge}>
                                                    ({savedPercent.toLocaleString('fa-IR')}٪ کاهش حجم)
                                                </span>
                                            </span>
                                        ) : compressImages ? (
                                            <span>
                                                تصاویر جدید در بهینه‌ترین حالت هستند (<span dir="ltr">{formatFileSize(totalCompressedBytes)}</span>).
                                            </span>
                                        ) : (
                                            <span>
                                                بدون فشرده‌سازی — حجم کل تصاویر جدید: <strong dir="ltr">{formatFileSize(totalOriginalBytes)}</strong>
                                            </span>
                                        )}
                                    </div>
                                )}

                                {galleryImages.length > 0 && (
                                    <div className={styles.imagePreviewGrid}>
                                        {galleryImages.map((item, idx) => {
                                            const isCover = idx === 0;
                                            const imgSrc = item.kind === 'existing' ? item.url : item.preview;
                                            const imgAlt = item.kind === 'existing'
                                                ? item.name
                                                : (compressImages ? (item.compressedFile?.name || item.originalFile.name) : item.originalFile.name);
                                            const activeSize = item.kind === 'new'
                                                ? (compressImages ? item.compressedSize : item.originalSize)
                                                : null;

                                            return (
                                                <div
                                                    key={item.key}
                                                    role="button"
                                                    tabIndex={saving ? -1 : 0}
                                                    className={`${styles.imagePreviewItem} ${isCover ? styles['imagePreviewItem--cover'] : styles['imagePreviewItem--selectable']}`}
                                                    onClick={() => !saving && !isCover && selectCoverImage(idx)}
                                                    onKeyDown={(e) => {
                                                        if (!saving && !isCover && (e.key === 'Enter' || e.key === ' ')) {
                                                            e.preventDefault();
                                                            selectCoverImage(idx);
                                                        }
                                                    }}
                                                    title={isCover ? 'تصویر کاور اصلی محصول' : 'کلیک کنید تا به عنوان تصویر کاور انتخاب شود'}
                                                    aria-label={isCover ? `تصویر کاور اصلی: ${imgAlt}` : `انتخاب ${imgAlt} به عنوان تصویر کاور اصلی`}
                                                >
                                                    <img src={imgSrc} alt={imgAlt} />
                                                    {activeSize != null && (
                                                        <span className={styles.imagePreviewItem__size} dir="ltr">
                                                            {formatFileSize(activeSize)}
                                                        </span>
                                                    )}
                                                    {isCover ? (
                                                        <span className={styles.imagePreviewItem__badge}>کاور اصلی</span>
                                                    ) : (
                                                        <span className={styles.imagePreviewItem__coverHint}>انتخاب کاور</span>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className={styles.imagePreviewItem__remove}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            removeGalleryImage(item.key);
                                                        }}
                                                        title="حذف تصویر"
                                                        aria-label="حذف تصویر"
                                                        disabled={saving}
                                                    >
                                                        <X size={12} aria-hidden="true" />
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                {activeCover && (
                                    <div className={styles.coverCropCard}>
                                        <div className={styles.coverCropPreview}>
                                            {coverCropPreviewStyle ? (
                                                <div className={styles.coverCropCanvas} style={coverCropPreviewStyle}>
                                                    <img
                                                        src={activeCover.url}
                                                        alt="پیش‌نمایش کادر کاور"
                                                        className={styles.coverCropCanvasImage}
                                                    />
                                                </div>
                                            ) : (
                                                <img
                                                    src={activeCover.url}
                                                    alt="پیش‌نمایش کادر کاور"
                                                    className={styles.coverCropDefaultImage}
                                                />
                                            )}
                                        </div>

                                        <div className={styles.coverCropMeta}>
                                            <div className={styles.coverCropHeading}>
                                                <h3 className={styles.coverCropTitle}>کادر کاور کارت محصول (16:9)</h3>
                                                {coverCrop && (
                                                    <AdminBadge status="کادر اختصاصی فعال" variant="success" />
                                                )}
                                            </div>
                                            <p className={styles.coverCropDesc}>
                                                فقط نمایش کارت‌های محصول برش می‌خورد؛ تصویر کامل در گالری محفوظ می‌ماند.
                                            </p>
                                            <div className={styles.coverCropActions}>
                                                <button
                                                    type="button"
                                                    className={styles.coverCropBtn}
                                                    onClick={() => setIsCropModalOpen(true)}
                                                    disabled={isBusy}
                                                >
                                                    <Crop size={14} aria-hidden="true" />
                                                    تنظیم کادر کاور (16:9)
                                                </button>
                                                {coverCrop && (
                                                    <button
                                                        type="button"
                                                        className={styles.coverCropResetBtn}
                                                        onClick={() => setCoverCrop(null)}
                                                        disabled={isBusy}
                                                    >
                                                        <RotateCcw size={14} aria-hidden="true" />
                                                        بازنشانی
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <span className={styles.hint}>
                                    روی هر تصویر کلیک کنید تا به عنوان تصویر کاور اصلی محصول در فروشگاه انتخاب شود.
                                </span>
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۵: توضیحات کامل و مشخصات فنی
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <FileText size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>توضیحات کامل و مشخصات فنی</h2>
                                <p className={styles.sectionSubtitle}>توضیحات تکمیلی و جدول ویژگی‌های محصول</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* ── توضیحات محصول ────────────────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label htmlFor="pf-description">توضیحات کامل محصول</label>
                                <textarea
                                    id="pf-description"
                                    className={styles.textarea}
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder="توضیحات کامل و جزئیات محصول را وارد کنید..."
                                    disabled={saving}
                                    rows={4}
                                />
                            </div>

                            {/* ── مشخصات فنی (Key-Value) ───────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label>مشخصات فنی (جدول ویژگی‌ها)</label>
                                <div className={styles.specsEditor}>
                                    {specifications.length > 0 ? (
                                        specifications.map((spec, index) => (
                                            <div key={index} className={styles.specRow}>
                                                <input
                                                    type="text"
                                                    className={styles.input}
                                                    placeholder="عنوان (مثلاً جنس یا برند)"
                                                    value={spec.key || ''}
                                                    onChange={(e) => updateSpec(index, 'key', e.target.value)}
                                                    disabled={saving}
                                                />
                                                <input
                                                    type="text"
                                                    className={styles.input}
                                                    placeholder="مقدار"
                                                    value={spec.value || ''}
                                                    onChange={(e) => updateSpec(index, 'value', e.target.value)}
                                                    disabled={saving}
                                                />
                                                <button
                                                    type="button"
                                                    className={styles.btnRemoveSpec}
                                                    onClick={() => removeSpec(index)}
                                                    disabled={saving}
                                                    title="حذف مشخصه"
                                                    aria-label="حذف مشخصه"
                                                >
                                                    <X size={14} aria-hidden="true" />
                                                </button>
                                            </div>
                                        ))
                                    ) : (
                                        <p className={styles.specsEmpty}>
                                            هنوز مشخصه‌ای ثبت نشده است. با دکمه زیر ویژگی جدید اضافه کنید.
                                        </p>
                                    )}

                                    <button
                                        type="button"
                                        className={styles.btnAddSpec}
                                        onClick={addSpec}
                                        disabled={saving}
                                    >
                                        <Plus size={15} aria-hidden="true" />
                                        افزودن مشخصه جدید
                                    </button>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۶: دسته‌بندی و برچسب‌ها
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <FolderTree size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>دسته‌بندی و برچسب‌ها</h2>
                                <p className={styles.sectionSubtitle}>طبقه‌بندی محصول برای نمایش در دسته‌ها و جستجوی فروشگاه</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* ── دسته‌بندی‌ها ──────────────────────────────── */}
                            <div className={styles.field}>
                                <label>دسته‌بندی‌ها</label>
                                <MultiSelect
                                    options={categories.map((c) => ({
                                        documentId: c.documentId || String(c.id),
                                        name: c.name || c.title,
                                    }))}
                                    selected={selectedCategories}
                                    onChange={setSelectedCategories}
                                    placeholder="هیچ دسته‌بندی‌ای وجود ندارد."
                                />
                            </div>

                            {/* ── تگ‌ها ────────────────────────────────────── */}
                            <div className={styles.field}>
                                <label>برچسب‌ها (تگ‌ها)</label>
                                <MultiSelect
                                    options={tags.map((t) => ({
                                        documentId: t.documentId || String(t.id),
                                        name: t.name || t.title,
                                    }))}
                                    selected={selectedTags}
                                    onChange={setSelectedTags}
                                    placeholder="هیچ تگی وجود ندارد."
                                />
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۷ (فقط حالت ویرایش): دیدگاه‌های محصول
                       ═══════════════════════════════════════════════════════════ */}
                    {isEdit && (
                        <section className={styles.formSection}>
                            <div className={styles.commentsHeader}>
                                <div className={styles.sectionHeader} style={{ borderBottom: 'none', paddingBottom: 0, marginBottom: 0 }}>
                                    <span className={styles.sectionIcon}>
                                        <MessageSquare size={18} aria-hidden="true" />
                                    </span>
                                    <div className={styles.sectionHeading}>
                                        <h2 className={styles.sectionTitle}>دیدگاه‌های محصول</h2>
                                        <p className={styles.sectionSubtitle}>
                                            مجموع {productComments.length.toLocaleString('fa-IR')} دیدگاه (
                                            {approvedCommentsCount.toLocaleString('fa-IR')} تاییدشده،{' '}
                                            {pendingCommentsCount.toLocaleString('fa-IR')} در انتظار تایید)
                                        </p>
                                    </div>
                                </div>
                                <AdminButton href="/admin/comments" variant="secondary" size="sm">
                                    مدیریت دیدگاه‌ها
                                </AdminButton>
                            </div>

                            {productComments.length > 0 ? (
                                <div className={styles.commentsList}>
                                    {productComments.slice(0, 5).map((cm) => (
                                        <div key={cm.documentId || cm.id} className={styles.commentItem}>
                                            <div className={styles.commentMeta}>
                                                <div className={styles.commentAuthorGroup}>
                                                    <span className={styles.commentAuthor}>{cm.name || 'سالک'}</span>
                                                    {cm.rating != null && (
                                                        <span className={styles.commentRating}>
                                                            <Star size={12} aria-hidden="true" />
                                                            {Number(cm.rating).toLocaleString('fa-IR')} از ۵
                                                        </span>
                                                    )}
                                                </div>
                                                <AdminBadge
                                                    status={cm.isApproved ? 'تاییدشده' : 'در انتظار'}
                                                    variant={cm.isApproved ? 'success' : 'warning'}
                                                />
                                            </div>
                                            <p className={styles.commentContent}>{cm.content}</p>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className={styles.commentsEmpty}>
                                    هنوز دیدگاهی برای این محصول ثبت نشده است.
                                </p>
                            )}
                        </section>
                    )}

                    {/* ── دکمه‌های عملیات ─────────────────────────────── */}
                    <div className={styles.formActions}>
                        <div className={styles.formActions__primary}>
                            <AdminButton
                                type="button"
                                variant="primary"
                                icon={Send}
                                loading={saving}
                                onClick={() => handleSubmit(true)}
                                disabled={isBusy}
                            >
                                {saving ? 'در حال انتشار...' : 'انتشار محصول'}
                            </AdminButton>

                            <AdminButton
                                type="button"
                                variant="secondary"
                                icon={Save}
                                loading={saving}
                                onClick={() => handleSubmit(false)}
                                disabled={isBusy}
                            >
                                {saving ? 'در حال ذخیره...' : 'ذخیره پیش‌نویس'}
                            </AdminButton>
                        </div>

                        {isEdit && (
                            <div className={styles.formActions__danger}>
                                <AdminButton
                                    type="button"
                                    variant="danger"
                                    icon={Trash2}
                                    onClick={() => setConfirmDelete(true)}
                                    disabled={saving || deleting}
                                >
                                    حذف محصول
                                </AdminButton>
                            </div>
                        )}
                    </div>
                </form>
            </div>

            {/* ─── Cover Crop Modal (16:9) ──────────────────────────────── */}
            <CoverCropModal
                isOpen={isCropModalOpen && !!activeCover}
                imageUrl={activeCover?.url || ''}
                initialCrop={coverCrop}
                onApply={(nextCrop) => {
                    setCoverCrop({ ...nextCrop, imageId: activeCover?.imageId ?? null });
                    setIsCropModalOpen(false);
                }}
                onReset={() => {
                    setCoverCrop(null);
                    setIsCropModalOpen(false);
                }}
                onClose={() => setIsCropModalOpen(false)}
            />

            {/* ─── Delete Confirmation ───────────────────────────────────── */}
            {confirmDelete && (
                <div className={styles.confirmOverlay} onClick={() => !deleting && setConfirmDelete(false)}>
                    <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()}>
                        <h3>حذف محصول</h3>
                        <p>
                            آیا از حذف <strong>«{product?.title}»</strong> اطمینان دارید؟
                            این عمل برگشت‌ناپذیر است.
                        </p>
                        <div className={styles.confirmBox__buttons}>
                            <button
                                className={styles.confirmBox__cancel}
                                onClick={() => setConfirmDelete(false)}
                                disabled={deleting}
                            >
                                انصراف
                            </button>
                            <button
                                className={styles.confirmBox__confirm}
                                onClick={handleDelete}
                                disabled={deleting}
                            >
                                {deleting ? 'در حال حذف...' : 'بله، حذف کن'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── Toast Notifications ──────────────────────────────────── */}
            <div className={styles.toastContainer} aria-live="polite">
                {toasts.map((t) => (
                    <div
                        key={t.id}
                        className={`${styles.toast} ${styles[`toast--${t.type}`]}`}
                        role="alert"
                    >
                        <span className={styles.toastIcon}>{TOAST_ICONS[t.type]}</span>
                        {t.message}
                    </div>
                ))}
            </div>
        </>
    );
}
