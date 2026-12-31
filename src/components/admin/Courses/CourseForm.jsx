'use client';

/**
 * @file src/components/admin/Courses/CourseForm.jsx
 * @description فرم ایجاد / ویرایش دوره – Client Component
 *
 * ✅ ویژگی‌ها:
 *   - تمام فیلدهای Course schema از Strapi
 *   - آپلود چند رسانه (media) با پیش‌نمایش
 *   - Chapters + nested Lessons (وقتی isChaptered=true)
 *   - Curriculum ساده (وقتی isChaptered=false)
 *   - TinyMCE برای فیلد content
 *   - دو دکمه: «ذخیره پیش‌نویس» و «انتشار»
 *   - Toast notifications
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
    CheckCircle2,
    XCircle,
    Info,
    Trash2,
    Tag,
    Image as ImageIcon,
    Layers,
    List,
    Save,
    Send,
    BookOpen,
    UploadCloud,
    FileText,
    Sparkles,
    Plus,
    X,
    ChevronLeft,
} from 'lucide-react';
import AdminButton from '../Shared/AdminButton';
import { uploadMedia as uploadMediaApi } from '@/lib/client/admin/mediaClient';
import { createCourse, updateCourse, deleteCourse } from '@/lib/client/admin/coursesClient';
import { STRAPI_API_URL } from '@/lib/api';
import { Editor } from '@tinymce/tinymce-react';
import styles from './Courses.module.scss';

const STRAPI_URL = STRAPI_API_URL;

// ── Toast ──────────────────────────────────────────────────────────────────────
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

// ── Helpers ────────────────────────────────────────────────────────────────────
function emptyLesson() {
    return { _key: Date.now() + Math.random(), title: '', isFree: false, videoUrl: '', audioUrl: '', duration: '' };
}

function emptyChapter() {
    return {
        _key: Date.now() + Math.random(),
        title: '',
        price: '',
        duration: '',
        lessons: [emptyLesson()],
        _open: true,
    };
}

// ── LessonRow sub-component ────────────────────────────────────────────────────
function LessonRow({ lesson, onChange, onRemove, disabled }) {
    return (
        <div className={styles.lessonRow}>
            <input
                type="text"
                className={styles.input}
                value={lesson.title}
                onChange={(e) => onChange({ ...lesson, title: e.target.value })}
                placeholder="عنوان جلسه *"
                disabled={disabled}
            />
            <div className={styles.lessonToggleWrap}>
                <input
                    type="checkbox"
                    checked={lesson.isFree}
                    onChange={(e) => onChange({ ...lesson, isFree: e.target.checked })}
                    disabled={disabled}
                    id={`l-free-${lesson._key}`}
                />
                <label htmlFor={`l-free-${lesson._key}`}>رایگان</label>
            </div>
            <input
                type="text"
                className={styles.input}
                value={lesson.videoUrl}
                onChange={(e) => onChange({ ...lesson, videoUrl: e.target.value })}
                placeholder="لینک ویدیو"
                dir="ltr"
                disabled={disabled}
            />
            <input
                type="text"
                className={styles.input}
                value={lesson.audioUrl}
                onChange={(e) => onChange({ ...lesson, audioUrl: e.target.value })}
                placeholder="لینک صوت"
                dir="ltr"
                disabled={disabled}
            />
            <input
                type="text"
                className={styles.input}
                value={lesson.duration}
                onChange={(e) => onChange({ ...lesson, duration: e.target.value })}
                placeholder="مدت زمان"
                disabled={disabled}
            />

            <button
                type="button"
                className={styles.btnRemoveLesson}
                onClick={onRemove}
                disabled={disabled}
                title="حذف جلسه"
                aria-label="حذف جلسه"
            >
                <X size={14} aria-hidden="true" />
            </button>
        </div>
    );
}

// ── ChapterCard sub-component ──────────────────────────────────────────────────
function ChapterCard({ chapter, index, onChange, onRemove, disabled }) {
    const [open, setOpen] = useState(chapter._open !== false);

    const updateLesson = (lessonIdx, updated) => {
        const newLessons = chapter.lessons.map((l, i) => (i === lessonIdx ? updated : l));
        onChange({ ...chapter, lessons: newLessons });
    };

    const removeLesson = (lessonIdx) => {
        onChange({ ...chapter, lessons: chapter.lessons.filter((_, i) => i !== lessonIdx) });
    };

    const addLesson = () => {
        onChange({ ...chapter, lessons: [...chapter.lessons, emptyLesson()] });
    };

    return (
        <div className={styles.chapterCard}>
            {/* Header */}
            <div className={styles.chapterHeader} onClick={() => setOpen((o) => !o)}>
                <span className={`${styles.chapterHeader__toggle} ${open ? styles['chapterHeader__toggle--open'] : ''}`}>
                    <ChevronLeft size={16} aria-hidden="true" />
                </span>
                <span className={styles.chapterHeader__index}>
                    فصل {(index + 1).toLocaleString('fa-IR')}
                </span>
                <span className={styles.chapterHeader__title}>
                    {chapter.title || '(بدون عنوان)'}
                </span>
                <span className={styles.chapterHeader__count}>
                    {(chapter.lessons?.length || 0).toLocaleString('fa-IR')} جلسه
                </span>
                <button
                    type="button"
                    className={styles.chapterHeader__remove}
                    onClick={(e) => { e.stopPropagation(); onRemove(); }}
                    disabled={disabled}
                >
                    <Trash2 size={13} aria-hidden="true" />
                    حذف فصل
                </button>
            </div>

            {/* Body */}
            {open && (
                <div className={styles.chapterBody}>
                    {/* Chapter meta */}
                    <div className={styles.chapterMeta}>
                        <div className={styles.field}>
                            <label>عنوان فصل <span className={styles.required}>*</span></label>
                            <input
                                type="text"
                                className={styles.input}
                                value={chapter.title}
                                onChange={(e) => onChange({ ...chapter, title: e.target.value })}
                                placeholder="مثال: مقدمات React"
                                disabled={disabled}
                            />
                        </div>
                        <div className={styles.field}>
                            <label>قیمت فصل (تومان)</label>
                            <input
                                type="number"
                                min="0"
                                className={styles.input}
                                value={chapter.price ?? ''}
                                onChange={(e) => onChange({ ...chapter, price: e.target.value })}
                                placeholder="0"
                                dir="ltr"
                                disabled={disabled}
                            />
                        </div>
                        <div className={styles.field}>
                            <label>مدت زمان فصل</label>
                            <input
                                type="text"
                                className={styles.input}
                                value={chapter.duration}
                                onChange={(e) => onChange({ ...chapter, duration: e.target.value })}
                                placeholder="مثال: ۳ ساعت"
                                disabled={disabled}
                            />
                        </div>
                    </div>

                    {/* Lessons */}
                    <div className={styles.lessonsList}>
                        <p className={styles.lessonsTitle}>
                            جلسات فصل <span>({(chapter.lessons?.length || 0).toLocaleString('fa-IR')} جلسه)</span>
                        </p>
                        {chapter.lessons?.length === 0 && (
                            <p className={styles.emptyHint}>
                                هنوز جلسه‌ای اضافه نشده است.
                            </p>
                        )}
                        {chapter.lessons?.map((lesson, lIdx) => (
                            <LessonRow
                                key={lesson._key ?? lIdx}
                                lesson={lesson}
                                onChange={(updated) => updateLesson(lIdx, updated)}
                                onRemove={() => removeLesson(lIdx)}
                                disabled={disabled}
                            />
                        ))}
                        <button
                            type="button"
                            className={styles.btnAddLesson}
                            onClick={addLesson}
                            disabled={disabled}
                        >
                            <Plus size={15} aria-hidden="true" />
                            افزودن جلسه
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

// ── CourseForm ─────────────────────────────────────────────────────────────────
export default function CourseForm({ course = null }) {
    const router = useRouter();
    const { toasts, addToast } = useToast();
    const fileInputRef = useRef(null);
    const editorRef = useRef(null);
    const isEdit = !!course;

    const [isMounted, setIsMounted] = useState(false);
    useEffect(() => { setIsMounted(true); }, []);

    // ── Field state ──────────────────────────────────────────────────────────
    const [title, setTitle] = useState(course?.title || '');
    const [slug, setSlug] = useState(course?.slug || '');
    const [price, setPrice] = useState(course?.price ?? '');
    const [discountPercent, setDiscountPercent] = useState(course?.discountPercent ?? '');
    const [discountUntil, setDiscountUntil] = useState(() => {
        if (!course?.discountUntil) return '';
        try {
            const d = new Date(course.discountUntil);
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

    const [isFree, setIsFree] = useState(course?.isFree ?? false);
    const [isChaptered, setIsChaptered] = useState(course?.isChaptered ?? false);
    const [publishedAt, setPublishedAt] = useState(course?.publishedAt || null);
    const isPublished = !!publishedAt;
    const [teaserUrl, setTeaserUrl] = useState(course?.teaserUrl || '');
    const [telegramLink, setTelegramLink] = useState(course?.telegramLink || course?.telegram_link || course?.telegramGroupLink || '');
    const [description, setDescription] = useState(() => {
        // Strapi Blocks → extract text
        if (Array.isArray(course?.description)) {
            return course.description
                .map((block) => (block.children || []).map((c) => c.text || '').join(''))
                .filter(Boolean)
                .join('\n');
        }
        return course?.description || '';
    });
    const [content, setContent] = useState(course?.content || '');

    // Chapters
    const [chapters, setChapters] = useState(() =>
        (course?.chapters || []).map((ch) => ({
            ...ch,
            _key: ch.id ?? Date.now() + Math.random(),
            _open: false,
            price: ch.price ?? '',
            lessons: (ch.lessons || []).map((l) => ({
                ...l,
                _key: l.id ?? Date.now() + Math.random(),
            })),
        }))
    );

    // Curriculum (simple lessons without chapters)
    const [curriculum, setCurriculum] = useState(() =>
        (course?.curriculum || []).map((l) => ({
            ...l,
            _key: l.id ?? Date.now() + Math.random(),
        }))
    );

    // Media
    const [existingMedia, setExistingMedia] = useState(
        (course?.media || []).map((m) => ({
            id: m.id,
            documentId: m.documentId,
            url: m.url?.startsWith('http') ? m.url : `${STRAPI_URL}${m.url}`,
            name: m.name,
        }))
    );
    const [newFiles, setNewFiles] = useState([]);
    const [isDragging, setIsDragging] = useState(false);

    const [saving, setSaving] = useState(false);

    // ── Auto-slug ────────────────────────────────────────────────────────────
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
        const validFiles = Array.from(files).filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
        validFiles.forEach((file) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                setNewFiles((prev) => [...prev, { file, preview: e.target.result }]);
            };
            reader.readAsDataURL(file);
        });
    }, []);

    const handleFileChange = (e) => addFiles(e.target.files);

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        addFiles(e.dataTransfer.files);
    };

    // ── Upload media ──────────────────────────────────────────────────────────
    async function uploadMedia(files) {
        if (!files.length) return [];
        const formData = new FormData();
        formData.append('path', 'media/courses');
        files.forEach(({ file }) => formData.append('files', file));
        const data = await uploadMediaApi(formData);
        return Array.isArray(data) ? data.map((f) => f.id) : [];
    }

    // ── Chapter helpers ───────────────────────────────────────────────────────
    const addChapter = () => setChapters((prev) => [...prev, emptyChapter()]);

    const updateChapter = (idx, updated) =>
        setChapters((prev) => prev.map((ch, i) => (i === idx ? updated : ch)));

    const removeChapter = (idx) =>
        setChapters((prev) => prev.filter((_, i) => i !== idx));

    // ── Curriculum helpers ────────────────────────────────────────────────────
    const addCurriculumLesson = () =>
        setCurriculum((prev) => [...prev, emptyLesson()]);

    const updateCurriculumLesson = (idx, updated) =>
        setCurriculum((prev) => prev.map((l, i) => (i === idx ? updated : l)));

    const removeCurriculumLesson = (idx) =>
        setCurriculum((prev) => prev.filter((_, i) => i !== idx));

    // ── Build clean payload ───────────────────────────────────────────────────
    function buildPayload(publish) {
        const currentContent = editorRef.current ? editorRef.current.getContent() : content;

        // description → Strapi Blocks format
        const descriptionBlocks = description.trim()
            ? description
                .split('\n')
                .filter((line) => line.trim() !== '')
                .map((line) => ({ type: 'paragraph', children: [{ type: 'text', text: line }] }))
            : [];

        // Clean chapters
        const cleanChapters = chapters
            .filter((ch) => ch.title?.trim())
            .map((ch) => ({
                title: ch.title.trim(),
                price: ch.price !== '' && ch.price != null ? Number(ch.price) : null,
                duration: ch.duration || null,
                lessons: (ch.lessons || [])
                    .filter((l) => l.title?.trim())
                    .map((l) => ({
                        title: l.title.trim(),
                        isFree: !!l.isFree,
                        videoUrl: l.videoUrl || null,
                        audioUrl: l.audioUrl || null,
                        duration: l.duration || null,
                    })),
            }));

        // Clean curriculum
        const cleanCurriculum = curriculum
            .filter((l) => l.title?.trim())
            .map((l) => ({
                title: l.title.trim(),
                isFree: !!l.isFree,
                videoUrl: l.videoUrl || null,
                audioUrl: l.audioUrl || null,
                duration: l.duration || null,
            }));

        const numPrice = price !== '' ? Number(price) : null;
        const numDiscount = discountPercent !== '' ? Math.min(100, Math.max(0, Number(discountPercent))) : 0;
        const resolvedDiscountUntil = discountUntil ? new Date(discountUntil).toISOString() : null;

        return {
            title: title.trim(),
            slug: slug.trim(),
            description: descriptionBlocks,
            price: numPrice,
            discountPercent: numDiscount,
            discountUntil: resolvedDiscountUntil,
            isFree,
            isChaptered,
            teaserUrl: teaserUrl.trim() || null,
            telegramLink: telegramLink.trim() || null,
            content: currentContent.trim() || null,
            chapters: isChaptered ? cleanChapters : [],
            curriculum: !isChaptered ? cleanCurriculum : [],
            publishedAt: publish ? (publishedAt || new Date().toISOString()) : null,
        };
    }

    // ── Submit ────────────────────────────────────────────────────────────────
    async function handleSubmit(publish) {
        if (!title.trim()) { addToast('عنوان دوره الزامی است', 'error'); return; }
        if (!slug.trim()) { addToast('اسلاگ دوره الزامی است', 'error'); return; }

        setSaving(true);
        try {
            // Upload new media
            let uploadedIds = [];
            if (newFiles.length > 0) {
                addToast('در حال آپلود رسانه...', 'info');
                uploadedIds = await uploadMedia(newFiles);
            }

            const existingIds = existingMedia.map((m) => m.id).filter(Boolean);
            const allMediaIds = [...existingIds, ...uploadedIds];

            const payload = { ...buildPayload(publish), media: allMediaIds };

            if (isEdit) {
                await updateCourse(course.documentId, payload);
            } else {
                await createCourse(payload);
            }

            addToast(
                publish
                    ? `دوره با موفقیت ${isEdit ? 'بروزرسانی و' : ''} منتشر شد`
                    : `پیش‌نویس با موفقیت ${isEdit ? 'بروزرسانی شد' : 'ذخیره شد'}`,
                'success'
            );

            router.refresh();
            setTimeout(() => router.push('/admin/courses'), 1500);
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
            await deleteCourse(course.documentId);
            addToast('دوره حذف شد', 'success');
            setTimeout(() => router.push('/admin/courses'), 1500);
        } catch (err) {
            addToast(err.message, 'error');
            setDeleting(false);
            setConfirmDelete(false);
        }
    }

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <>
            <div className={styles.formWrapper}>
                <form className={styles.formStack} onSubmit={(e) => e.preventDefault()} noValidate>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۱: اطلاعات اصلی دوره
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <BookOpen size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>اطلاعات اصلی دوره</h2>
                                <p className={styles.sectionSubtitle}>عنوان، نشانی اینترنتی (Slug)، لینک‌های ارتباطی و تنظیمات دوره</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* ── عنوان ─────────────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="cf-title">
                                    عنوان دوره <span className={styles.required}>*</span>
                                </label>
                                <input
                                    id="cf-title"
                                    type="text"
                                    className={styles.input}
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="مثال: دوره کامل React"
                                    disabled={saving}
                                    required
                                />
                            </div>

                            {/* ── اسلاگ ────────────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="cf-slug">
                                    اسلاگ (Slug) <span className={styles.required}>*</span>
                                </label>
                                <input
                                    id="cf-slug"
                                    type="text"
                                    className={styles.input}
                                    value={slug}
                                    onChange={(e) => setSlug(e.target.value)}
                                    placeholder="course-slug"
                                    dir="ltr"
                                    disabled={saving}
                                />
                                <span className={styles.hint}>اسلاگ منحصربه‌فرد و به حروف لاتین یا فارسی کوچک.</span>
                            </div>

                            {/* ── لینک تیزر ───────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="cf-teaser">لینک ویدیو تیزر</label>
                                <input
                                    id="cf-teaser"
                                    type="text"
                                    className={styles.input}
                                    value={teaserUrl}
                                    onChange={(e) => setTeaserUrl(e.target.value)}
                                    placeholder="https://..."
                                    dir="ltr"
                                    disabled={saving}
                                />
                            </div>

                            {/* ── لینک گروه تلگرام ──────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="cf-telegram">لینک گروه تلگرام دوره (مخصوص دانشجویان)</label>
                                <input
                                    id="cf-telegram"
                                    type="text"
                                    className={styles.input}
                                    value={telegramLink}
                                    onChange={(e) => setTelegramLink(e.target.value)}
                                    placeholder="https://t.me/joinchat/... یا https://t.me/..."
                                    dir="ltr"
                                    disabled={saving}
                                />
                            </div>

                            {/* ── رایگان / فصل‌بندی ────────────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label>تنظیمات دوره</label>
                                <div className={styles.toggleGroup}>
                                    <label
                                        htmlFor="cf-isFree"
                                        className={`${styles.toggleRow} ${saving ? styles['toggleRow--disabled'] : ''}`}
                                    >
                                        <input
                                            id="cf-isFree"
                                            type="checkbox"
                                            className={styles.toggleInput}
                                            checked={isFree}
                                            onChange={(e) => !saving && setIsFree(e.target.checked)}
                                            disabled={saving}
                                        />
                                        <span className={styles.toggleTrack} />
                                        <span className={styles.toggleLabelText}>
                                            {isFree ? <CheckCircle2 size={15} aria-hidden="true" /> : <XCircle size={15} aria-hidden="true" />}
                                            دوره رایگان است
                                        </span>
                                    </label>
                                    <label
                                        htmlFor="cf-isChaptered"
                                        className={`${styles.toggleRow} ${styles['toggleRow--accent']} ${saving ? styles['toggleRow--disabled'] : ''}`}
                                    >
                                        <input
                                            id="cf-isChaptered"
                                            type="checkbox"
                                            className={styles.toggleInput}
                                            checked={isChaptered}
                                            onChange={(e) => !saving && setIsChaptered(e.target.checked)}
                                            disabled={saving}
                                        />
                                        <span className={styles.toggleTrack} />
                                        <span className={styles.toggleLabelText}>
                                            <Layers size={15} aria-hidden="true" />
                                            دوره فصل‌بندی دارد (Chaptered)
                                        </span>
                                    </label>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۲: قیمت‌گذاری و تخفیف
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <Tag size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>قیمت‌گذاری و تخفیف</h2>
                                <p className={styles.sectionSubtitle}>شهریه اصلی دوره، درصد تخفیف و مهلت زمان انقضا</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* ── قیمت ─────────────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="cf-price">
                                    قیمت اصلی (تومان) <span className={styles.required}>*</span>
                                </label>
                                <input
                                    id="cf-price"
                                    type="number"
                                    min="0"
                                    className={styles.input}
                                    value={price}
                                    onChange={(e) => setPrice(e.target.value)}
                                    placeholder="0"
                                    dir="ltr"
                                    disabled={saving}
                                />
                            </div>

                            {/* ── درصد تخفیف ─────────────────────────────────── */}
                            <div className={styles.field}>
                                <label htmlFor="cf-discount">
                                    درصد تخفیف (٪)
                                </label>
                                <input
                                    id="cf-discount"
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
                                <span className={styles.hint}>عددی بین ۰ تا ۱۰۰ درصد.</span>
                            </div>

                            {/* ── مهلت زمان تخفیف ───────────────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label htmlFor="cf-discount-until">
                                    مهلت زمان تخفیف (انقضا)
                                </label>
                                <input
                                    id="cf-discount-until"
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
                            {Number(price) > 0 && Number(discountPercent) > 0 && !isFree && (
                                <div className={`${styles.discountPreview} ${styles['field--full']}`}>
                                    <div className={styles.discountPreview__main}>
                                        <span className={styles.discountPreview__label}>
                                            <Tag size={14} aria-hidden="true" />
                                            شهریه نهایی دوره با تخفیف:
                                        </span>
                                        <strong className={styles.discountPreview__price}>
                                            {Math.round(Number(price) * (1 - Number(discountPercent) / 100)).toLocaleString('fa-IR')} تومان
                                        </strong>
                                    </div>
                                    <span className={styles.discountPreview__saving}>
                                        <Sparkles size={13} aria-hidden="true" />
                                        سود دانشجو: {Math.round(Number(price) * (Number(discountPercent) / 100)).toLocaleString('fa-IR')} تومان ({Number(discountPercent).toLocaleString('fa-IR')}٪)
                                    </span>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۳: رسانه دوره
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <ImageIcon size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>رسانه دوره</h2>
                                <p className={styles.sectionSubtitle}>آپلود تصویر کاور و فایل‌های رسانه‌ای دوره</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label>تصاویر و ویدیوهای دوره</label>

                                {/* Preview grid */}
                                {(existingMedia.length > 0 || newFiles.length > 0) && (
                                    <div className={styles.imagePreviewGrid}>
                                        {existingMedia.map((m) => (
                                            <div key={m.documentId} className={styles.imagePreviewItem}>
                                                <img src={m.url} alt={m.name} />
                                                <button
                                                    type="button"
                                                    className={styles.imagePreviewItem__remove}
                                                    onClick={() =>
                                                        setExistingMedia((prev) =>
                                                            prev.filter((x) => x.documentId !== m.documentId)
                                                        )
                                                    }
                                                    title="حذف رسانه"
                                                    aria-label="حذف رسانه"
                                                    disabled={saving}
                                                >
                                                    <X size={12} aria-hidden="true" />
                                                </button>
                                            </div>
                                        ))}
                                        {newFiles.map((f, i) => (
                                            <div key={i} className={styles.imagePreviewItem}>
                                                <img src={f.preview} alt="new" />
                                                <button
                                                    type="button"
                                                    className={styles.imagePreviewItem__remove}
                                                    onClick={() => setNewFiles((prev) => prev.filter((_, j) => j !== i))}
                                                    title="حذف رسانه"
                                                    aria-label="حذف رسانه"
                                                    disabled={saving}
                                                >
                                                    <X size={12} aria-hidden="true" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Drop zone */}
                                <div
                                    className={`${styles.imageUploadZone} ${isDragging ? styles['imageUploadZone--drag'] : ''}`}
                                    onClick={() => fileInputRef.current?.click()}
                                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                                    onDragLeave={() => setIsDragging(false)}
                                    onDrop={handleDrop}
                                    role="button"
                                    tabIndex={0}
                                    aria-label="آپلود رسانه"
                                >
                                    <span className={styles.uploadIcon}>
                                        <UploadCloud size={26} aria-hidden="true" />
                                    </span>
                                    <p className={styles.uploadTitle}>برای آپلود کلیک کنید یا فایل را اینجا رها کنید</p>
                                    <p className={styles.uploadHint}>فرمت‌های پشتیبانی‌شده: تصویر یا ویدیو</p>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        multiple
                                        accept="image/*,video/*"
                                        onChange={handleFileChange}
                                        disabled={saving}
                                    />
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۴: توضیحات و محتوای دوره
                       ═══════════════════════════════════════════════════════════ */}
                    <section className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <span className={styles.sectionIcon}>
                                <FileText size={18} aria-hidden="true" />
                            </span>
                            <div className={styles.sectionHeading}>
                                <h2 className={styles.sectionTitle}>توضیحات و محتوای دوره</h2>
                                <p className={styles.sectionSubtitle}>توضیحات کوتاه و محتوای کامل دوره با ویرایشگر بصری</p>
                            </div>
                        </div>

                        <div className={styles.formGrid}>
                            {/* ── توضیحات کوتاه ────────────────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label htmlFor="cf-desc">توضیحات (Rich Text)</label>
                                <textarea
                                    id="cf-desc"
                                    className={`${styles.textarea} ${styles['textarea--compact']}`}
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder="توضیح کلی دوره برای نمایش در صفحه دوره..."
                                    disabled={saving}
                                    rows={3}
                                />
                                <span className={styles.hint}>متن ساده یا چند پاراگراف. هر خط به یک پاراگراف تبدیل می‌شود.</span>
                            </div>

                            {/* ── محتوا با TinyMCE ──────────────────────────── */}
                            <div className={`${styles.field} ${styles['field--full']}`}>
                                <label>محتوای کامل دوره (ویرایشگر بصری)</label>
                                {isMounted ? (
                                    <Editor
                                        tinymceScriptSrc="/tinymce/tinymce.min.js"
                                        onInit={(_evt, editor) => (editorRef.current = editor)}
                                        initialValue={course?.content || content || ''}
                                        init={{
                                            height: 480,
                                            menubar: false,
                                            license_key: 'gpl',
                                            language: 'fa',
                                            language_url: '/tinymce/langs/fa.js',
                                            directionality: 'rtl',
                                            plugins: [
                                                'advlist', 'autolink', 'lists', 'link', 'image', 'charmap', 'preview',
                                                'anchor', 'searchreplace', 'visualblocks', 'code', 'fullscreen',
                                                'insertdatetime', 'media', 'table', 'help', 'wordcount',
                                            ],
                                            toolbar:
                                                'undo redo | blocks | ' +
                                                'bold italic forecolor | alignright aligncenter alignleft alignjustify | ' +
                                                'bullist numlist outdent indent | ' +
                                                'table link image media | code preview fullscreen | removeformat',
                                            content_style:
                                                'body { font-family:tahoma,arial,sans-serif; font-size:14px; direction: rtl; text-align: right; }',
                                        }}
                                    />
                                ) : (
                                    <div className={styles.editorPlaceholder}>
                                        در حال بارگذاری ویرایشگر...
                                    </div>
                                )}
                                <span className={styles.hint}>
                                    محتوای کامل دوره، معرفی مدرس، پیش‌نیازها و هر اطلاعات تکمیلی دیگر.
                                </span>
                            </div>
                        </div>
                    </section>

                    {/* ═══════════════════════════════════════════════════════════
                        بخش ۵: فصل‌ها یا سرفصل‌های دوره
                       ═══════════════════════════════════════════════════════════ */}
                    {isChaptered ? (
                        <section className={styles.formSection}>
                            <div className={styles.sectionHeader}>
                                <span className={styles.sectionIcon}>
                                    <Layers size={18} aria-hidden="true" />
                                </span>
                                <div className={styles.sectionHeading}>
                                    <h2 className={styles.sectionTitle}>فصل‌های دوره</h2>
                                    <p className={styles.sectionSubtitle}>مدیریت فصل‌ها، قیمت هر فصل و جلسات زیرمجموعه</p>
                                </div>
                            </div>

                            <div className={styles.repeatableList}>
                                {chapters.length === 0 && (
                                    <p className={styles.emptyHint}>
                                        هنوز فصلی اضافه نشده. با دکمه زیر اولین فصل را بسازید.
                                    </p>
                                )}
                                {chapters.map((ch, idx) => (
                                    <ChapterCard
                                        key={ch._key ?? idx}
                                        chapter={ch}
                                        index={idx}
                                        onChange={(updated) => updateChapter(idx, updated)}
                                        onRemove={() => removeChapter(idx)}
                                        disabled={saving}
                                    />
                                ))}

                                <button
                                    type="button"
                                    className={styles.btnAddChapter}
                                    onClick={addChapter}
                                    disabled={saving}
                                >
                                    <Plus size={15} aria-hidden="true" />
                                    افزودن فصل جدید
                                </button>
                            </div>
                        </section>
                    ) : (
                        <section className={styles.formSection}>
                            <div className={styles.sectionHeader}>
                                <span className={styles.sectionIcon}>
                                    <List size={18} aria-hidden="true" />
                                </span>
                                <div className={styles.sectionHeading}>
                                    <h2 className={styles.sectionTitle}>سرفصل‌های دوره (Curriculum)</h2>
                                    <p className={styles.sectionSubtitle}>فهرست جلسات، لینک ویدیو، صوت و مدت زمان هر جلسه</p>
                                </div>
                            </div>

                            <div className={styles.repeatableList}>
                                {curriculum.length === 0 && (
                                    <p className={styles.emptyHint}>
                                        هنوز سرفصلی اضافه نشده است.
                                    </p>
                                )}
                                <div className={styles.lessonsList}>
                                    {curriculum.map((lesson, idx) => (
                                        <LessonRow
                                            key={lesson._key ?? idx}
                                            lesson={lesson}
                                            onChange={(updated) => updateCurriculumLesson(idx, updated)}
                                            onRemove={() => removeCurriculumLesson(idx)}
                                            disabled={saving}
                                        />
                                    ))}
                                </div>
                                <button
                                    type="button"
                                    className={styles.btnAddLesson}
                                    onClick={addCurriculumLesson}
                                    disabled={saving}
                                >
                                    <Plus size={15} aria-hidden="true" />
                                    افزودن سرفصل
                                </button>
                            </div>
                        </section>
                    )}

                    {/* ── Form Actions ──────────────────────────────────── */}
                    <div className={styles.formActions}>
                        <div className={styles.formActions__primary}>
                            <AdminButton
                                type="button"
                                variant="primary"
                                icon={Send}
                                loading={saving}
                                onClick={() => handleSubmit(true)}
                                disabled={saving}
                            >
                                {saving ? 'در حال انتشار...' : 'انتشار دوره'}
                            </AdminButton>

                            <AdminButton
                                type="button"
                                variant="secondary"
                                icon={Save}
                                loading={saving}
                                onClick={() => handleSubmit(false)}
                                disabled={saving}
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
                                    حذف دوره
                                </AdminButton>
                            </div>
                        )}
                    </div>
                </form>
            </div>

            {/* ── Delete Confirm ────────────────────────────────────────── */}
            {confirmDelete && (
                <div className={styles.confirmOverlay} onClick={() => !deleting && setConfirmDelete(false)}>
                    <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()}>
                        <h3>حذف دوره</h3>
                        <p>
                            آیا از حذف <strong>«{course?.title}»</strong> اطمینان دارید؟
                            این عمل غیرقابل بازگشت است.
                        </p>
                        <div className={styles.confirmBox__buttons}>
                            <button
                                type="button"
                                className={styles.confirmBox__cancel}
                                onClick={() => setConfirmDelete(false)}
                                disabled={deleting}
                            >
                                انصراف
                            </button>
                            <button
                                type="button"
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

            {/* ── Toast ────────────────────────────────────────────────── */}
            <div className={styles.toastContainer} aria-live="polite">
                {toasts.map((t) => (
                    <div key={t.id} className={`${styles.toast} ${styles[`toast--${t.type}`]}`} role="alert">
                        <span className={styles.toastIcon}>{TOAST_ICONS[t.type]}</span>
                        {t.message}
                    </div>
                ))}
            </div>
        </>
    );
}
