'use client';

/**
 * @file src/components/admin/Users/UserCommentItem.jsx
 * @description کامپوننت مدیریت یک کامنت در پنل ادمین
 *
 * قابلیت‌ها:
 *  - تأیید / رد کامنت (PUT /api/admin/comments/:id)
 *  - پاسخ دادن inline (POST /api/admin/comments)
 *  - لینک مستقیم به صفحه زنده (مقاله، محصول یا دوره)
 */

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Check, X, MessageSquare, ExternalLink, Send, Loader2, Trash2 } from 'lucide-react';
import styles from './Users.module.scss';
import AdminBadge from '../Shared/AdminBadge';
import AdminConfirmDialog from '../Shared/AdminConfirmDialog';
import { useAdminToast, AdminToastViewport } from '../Shared/AdminToast';
import { updateCommentStatus, replyToComment, deleteComment } from '@/lib/client/admin/commentsClient';
import { formatPersianDateSafe } from '@/lib/admin/formatPersianDate';

export default function UserCommentItem({ comment, onUpdate, onDelete }) {
    const [approving, setApproving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [replying, setReplying] = useState(false);
    const [replyText, setReplyText] = useState('');
    const [replyLoading, setReplyLoading] = useState(false);
    const [localApproved, setLocalApproved] = useState(Boolean(comment.isApproved));
    const { toasts, toast, dismiss } = useAdminToast();

    useEffect(() => {
        setLocalApproved(Boolean(comment.isApproved));
    }, [comment.isApproved]);

    /* ── ساخت لینک صفحه زنده ──────────────────────────────────────────────── */
    const getLiveLink = () => {
        if (comment.product?.slug)
            return `/product/${comment.product.slug}#comment-${comment.id}`;
        if (comment.article?.slug)
            return `/articles/${comment.article.slug}#comment-${comment.id}`;
        if (comment.course?.slug)
            return `/courses/${comment.course.slug}#comment-${comment.id}`;
        return null;
    };

    const liveLink = getLiveLink();

    /* ── تأیید / رد کامنت ─────────────────────────────────────────────────── */
    const handleToggleApprove = async (newVal) => {
        setApproving(true);
        try {
            await updateCommentStatus(comment.id, comment.documentId, newVal);
            setLocalApproved(newVal);
            onUpdate?.({ isApproved: newVal });
        } catch (err) {
            toast(err.message || 'خطا در تغییر وضعیت نظر', 'error');
        } finally {
            setApproving(false);
        }
    };

    /* ── حذف کامنت ─────────────────────────────────────────────────────────── */
    const handleConfirmDelete = async () => {
        if (!comment.documentId) return;
        setDeleting(true);
        try {
            await deleteComment(comment.documentId);
            setConfirmOpen(false);
            onDelete?.(comment.id);
        } catch (err) {
            toast(err.message || 'خطا در حذف نظر', 'error');
        } finally {
            setDeleting(false);
        }
    };

    /* ── ارسال پاسخ ────────────────────────────────────────────────────────── */
    const handleReply = async () => {
        if (!replyText.trim()) return;
        setReplyLoading(true);
        try {
            const payload = {
                content: replyText.trim(),
                isApproved: true,
                comment_parent: comment.documentId,
                // انتقال ID رابطه‌ها تا پاسخ در صفحه صحیح نمایش داده شود
                ...(comment.product?.documentId && { product: comment.product.documentId }),
                ...(comment.article?.documentId && { article: comment.article.documentId }),
                ...(comment.course?.documentId && { course: comment.course.documentId }),
            };

            const res = await replyToComment(payload);
            const created = res?.data || res;
            const createdAttrs = created?.attributes || created;
            const newReply = {
                id: created?.id || Date.now(),
                documentId: created?.documentId || String(created?.id || Date.now()),
                content: createdAttrs?.content || payload.content,
                isApproved: true,
                createdAt: createdAttrs?.createdAt || new Date().toISOString(),
                authorName: 'ادمین',
            };
            onUpdate?.({ replies: [...(comment.replies || []), newReply] });

            setReplyText('');
            setReplying(false);
        } catch (err) {
            toast(err.message || 'خطا در ارسال پاسخ', 'error');
        } finally {
            setReplyLoading(false);
        }
    };

    /* ── نام محتوای مرتبط ──────────────────────────────────────────────────── */
    const relatedLabel = comment.product?.title
        ? `محصول: ${comment.product.title}`
        : comment.article?.title
            ? `مقاله: ${comment.article.title}`
            : comment.course?.title
                ? `دوره: ${comment.course.title}`
                : null;

    return (
        <div className={styles.commentItem}>
            {/* ─── هدر: وضعیت + تاریخ ──────────────────────────────────── */}
            <div className={styles.commentHeader}>
                <AdminBadge
                    text={localApproved ? 'تأیید شده' : 'در انتظار تأیید'}
                    variant={localApproved ? 'success' : 'warning'}
                />
                <span className={styles.date}>
                    {formatPersianDateSafe(comment.createdAt, { dateStyle: 'medium' })}
                </span>
            </div>

            {/* ─── محتوای مرتبط ───────────────────────────────────────── */}
            {relatedLabel && (
                <div className={styles.commentRelated}>{relatedLabel}</div>
            )}

            {/* ─── متن کامنت ──────────────────────────────────────────── */}
            <div className={styles.commentContent}>{comment.content}</div>

            {/* ─── پاسخ‌های ثبت‌شده ──────────────────────────────────── */}
            {comment.replies?.length > 0 && (
                <div className={styles.repliesList}>
                    {comment.replies.map((reply) => (
                        <div key={reply.id || reply.documentId} className={styles.replyItem}>
                            <div className={styles.replyItemHeader}>
                                <strong>{reply.authorName || 'ادمین'}</strong>
                                <span>{formatPersianDateSafe(reply.createdAt, { dateStyle: 'medium' })}</span>
                            </div>
                            <div>{reply.content}</div>
                        </div>
                    ))}
                </div>
            )}

            {/* ─── دکمه‌های عملیات ─────────────────────────────────────── */}
            <div className={styles.commentActions}>
                {/* تأیید */}
                {!localApproved && (
                    <button
                        className={styles.btnApprove}
                        disabled={approving || deleting}
                        onClick={() => handleToggleApprove(true)}
                        title="تأیید کامنت"
                    >
                        {approving
                            ? <Loader2 size={14} className={styles.spinIcon} />
                            : <Check size={14} />
                        }
                        تأیید
                    </button>
                )}

                {/* رد / پنهان کردن */}
                {localApproved && (
                    <button
                        className={styles.btnReject}
                        disabled={approving || deleting}
                        onClick={() => handleToggleApprove(false)}
                        title="پنهان کردن کامنت"
                    >
                        {approving
                            ? <Loader2 size={14} className={styles.spinIcon} />
                            : <X size={14} />
                        }
                        رد
                    </button>
                )}

                {/* پاسخ */}
                <button
                    className={`${styles.btnAction} ${styles.btnReply}`}
                    onClick={() => setReplying((v) => !v)}
                    disabled={deleting}
                    title="پاسخ دادن"
                >
                    <MessageSquare size={14} />
                    پاسخ
                </button>

                {/* حذف */}
                {onDelete && comment.documentId && (
                    <button
                        className={styles.btnDelete}
                        onClick={() => setConfirmOpen(true)}
                        disabled={deleting || approving}
                        title="حذف کامنت"
                    >
                        {deleting
                            ? <Loader2 size={14} className={styles.spinIcon} />
                            : <Trash2 size={14} />
                        }
                        حذف
                    </button>
                )}

                {/* مشاهده در سایت */}
                {liveLink && (
                    <Link
                        href={liveLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${styles.btnAction} ${styles.btnLive}`}
                        title="مشاهده در سایت"
                    >
                        <ExternalLink size={14} />
                        مشاهده در سایت
                    </Link>
                )}
            </div>

            {/* ─── باکس پاسخ inline ────────────────────────────────────── */}
            {replying && (
                <div className={styles.replyBox}>
                    <textarea
                        className={styles.replyTextarea}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="پاسخ ادمین را بنویسید..."
                        rows={3}
                        disabled={replyLoading}
                    />
                    <div className={styles.replyBoxActions}>
                        <button
                            className={styles.btnApprove}
                            onClick={handleReply}
                            disabled={replyLoading || !replyText.trim()}
                        >
                            {replyLoading
                                ? <Loader2 size={14} className={styles.spinIcon} />
                                : <Send size={14} />
                            }
                            ارسال پاسخ
                        </button>
                        <button
                            className={styles.btnAction}
                            onClick={() => { setReplying(false); setReplyText(''); }}
                            disabled={replyLoading}
                        >
                            انصراف
                        </button>
                    </div>
                </div>
            )}

            <AdminConfirmDialog
                isOpen={confirmOpen}
                onClose={() => !deleting && setConfirmOpen(false)}
                onConfirm={handleConfirmDelete}
                title="حذف نظر"
                message="آیا از حذف این نظر مطمئن هستید؟"
                confirmLabel="حذف نظر"
                loading={deleting}
            />
            <AdminToastViewport toasts={toasts} onDismiss={dismiss} />
        </div>
    );
}
