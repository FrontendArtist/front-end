'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { Eye, Trash2, Mail, MailOpen, AlertCircle, Info, Search, CheckCircle2, XCircle } from 'lucide-react';
import styles from './Messages.module.scss';
import MessageReadModal from './MessageReadModal';
import AdminSearch from '../Shared/AdminSearch';
import { AdminTableContainer, AdminTable, AdminToolbar } from '../Shared/AdminTable';
import AdminBadge from '../Shared/AdminBadge';
import AdminButton from '../Shared/AdminButton';
import { AdminTabs } from '../Shared/AdminTabs';
import AdminLazyLoad from '../Shared/AdminLazyLoad';
import { useAdminLazyLoad } from '../Shared/useAdminLazyLoad';
import { fetchAdminMessages, updateMessage, deleteMessage } from '@/lib/client/admin/messagesClient';
import { triggerAdminBadgesRefresh } from '@/lib/admin/adminBadgeEvents';

const TOAST_ICONS = {
    success: <CheckCircle2 size={16} aria-hidden="true" />,
    error: <XCircle size={16} aria-hidden="true" />,
    info: <Info size={16} aria-hidden="true" />,
};

function useToast() {
    const [toasts, setToasts] = useState([]);

    const addToast = useCallback((message, type = 'success') => {
        const id = Date.now();
        setToasts((prev) => [...prev, { id, message, type }]);
        setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id));
        }, 3500);
    }, []);

    return { toasts, addToast };
}

export default function MessagesTable({ initialMessages = [], initialMeta = null }) {
    const { toasts, addToast } = useToast();

    // ── Lazy Loading State ───────────────────────────────────────────────────
    const {
        items: messages,
        setItems: setMessages,
        total: totalMessages,
        hasMore,
        isLoading: isLoadingMore,
        loadError,
        loadMore: loadMoreMessages,
        sentinelRef,
    } = useAdminLazyLoad({
        initialItems: initialMessages,
        initialMeta,
        fetchFn: fetchAdminMessages,
        chunkSize: 20,
        idKey: 'documentId',
    });

    const [searchQuery, setSearchQuery] = useState('');
    const [filterType, setFilterType] = useState('all'); // 'all' | 'read' | 'unread'
    const [selectedMessage, setSelectedMessage] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);

    // ── Fetch Details & Mark as Read ─────────────────────────────────────────
    const handleOpenMessage = async (message) => {
        setSelectedMessage(message);

        // If it's already read, no need to call API
        if (message.isRead) return;

        try {
            await updateMessage(message.documentId, { isRead: true });

            // Immediately reflect marking as read locally
            setMessages((prev) =>
                prev.map((m) =>
                    m.documentId === message.documentId ? { ...m, isRead: true } : m
                )
            );
            triggerAdminBadgesRefresh();
        } catch (error) {
            console.error('Failed to mark message as read:', error);
            // Non-blocking error, we still let user see the message
        }
    };

    // ── Single message delete handler ─────────────────────────────────────────
    const handleDeleteMessage = async (documentId) => {
        setIsDeleting(true);
        try {
            await deleteMessage(documentId);

            // Successfully deleted
            setMessages((prev) => prev.filter((m) => m.documentId !== documentId));
            triggerAdminBadgesRefresh();
            addToast('پیام تماس با موفقیت حذف شد', 'success');

            // Close modal/confirm overlay if open
            setSelectedMessage(null);
            setDeleteTarget(null);
        } catch (error) {
            console.error('Failed to delete message:', error);
            addToast('خطا در حذف پیام تماس', 'error');
        } finally {
            setIsDeleting(false);
        }
    };

    // ── Filter and Search ────────────────────────────────────────────────────
    const filteredMessages = useMemo(() => {
        return messages.filter((m) => {
            // Apply search filter (name, info, subject, body content)
            const q = searchQuery.trim().toLowerCase();
            const textMatch = !q ? true : (
                m.name?.toLowerCase().includes(q) ||
                m.contactInfo?.toLowerCase().includes(q) ||
                m.subject?.toLowerCase().includes(q) ||
                m.body?.toLowerCase().includes(q)
            );

            // Apply select/filter tabs (all, read, unread)
            if (filterType === 'read') {
                return textMatch && m.isRead === true;
            }
            if (filterType === 'unread') {
                return textMatch && m.isRead === false;
            }
            return textMatch;
        });
    }, [messages, searchQuery, filterType]);

    const formatDate = (dateString) => {
        try {
            return new Intl.DateTimeFormat('fa-IR', {
                dateStyle: 'medium',
                timeStyle: 'short',
            }).format(new Date(dateString));
        } catch {
            return '—';
        }
    };

    const headers = ['#', 'فرستنده', 'موضوع', 'اطلاعات تماس', 'تاریخ ارسال', 'وضعیت', 'عملیات'];

    return (
        <>
            <AdminTableContainer>
                {/* ── Table Toolbar Actions ───────────────────────────────────── */}
                <AdminToolbar>
                    <AdminTabs
                        tabs={[
                            { id: 'all', label: 'همه', count: new Intl.NumberFormat('fa-IR').format(totalMessages || messages.length) },
                            {
                                id: 'unread',
                                label: 'خوانده نشده',
                                count: new Intl.NumberFormat('fa-IR').format(messages.filter((m) => !m.isRead).length),
                                hot: messages.some((m) => !m.isRead),
                            },
                            { id: 'read', label: 'خوانده شده' },
                        ]}
                        activeTab={filterType}
                        onChange={setFilterType}
                        ariaLabel="فیلتر وضعیت پیام‌ها"
                    />

                    <AdminSearch
                        placeholder="جستجو در پیام‌ها (نام، ایمیل، موبایل، موضوع، متن)..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </AdminToolbar>

                {/* ── Messages Table ────────────────────────────────────────── */}
                {filteredMessages.length === 0 ? (
                    <div className={styles.emptyState}>
                        <AlertCircle size={28} style={{ opacity: 0.5, marginBottom: '8px' }} />
                        <p>هیچ پیام تماسی یافت نشد.</p>
                    </div>
                ) : (
                    <AdminTable headers={headers} className={styles.responsiveTable}>
                            {filteredMessages.map((msg, index) => {
                                const rowNumber = index + 1;
                                return (
                                    <tr
                                        key={msg.documentId}
                                        onClick={() => handleOpenMessage(msg)}
                                        className={`${styles.row} ${!msg.isRead ? styles['row--unread'] : ''}`}
                                        style={{ cursor: 'pointer' }}
                                    >
                                        <td data-label="ردیف">{new Intl.NumberFormat('fa-IR').format(rowNumber)}</td>
                                        <td className={styles.mobileFullCell}>{msg.name}</td>
                                        <td data-label="موضوع" className={styles.mobileFullRow}>
                                            <div className={styles.subjectText} title={msg.subject}>
                                                {msg.subject || 'بدون موضوع'}
                                            </div>
                                        </td>
                                        <td data-label="راه ارتباطی" className={`${styles.contactInfoText} ${styles.mobileFullRow}`}>{msg.contactInfo}</td>
                                        <td data-label="تاریخ">{formatDate(msg.createdAt)}</td>
                                        <td data-label="وضعیت">
                                            <AdminBadge
                                                status={msg.isRead ? 'خوانده‌ شده' : 'خوانده‌ نشده'}
                                                variant={msg.isRead ? 'info' : 'warning'}
                                            />
                                        </td>
                                        <td className={styles.mobileActionsCell} onClick={(e) => e.stopPropagation()}>
                                            <div style={{ display: 'flex', gap: '4px' }}>
                                                <AdminButton
                                                    variant="default"
                                                    onClick={() => handleOpenMessage(msg)}
                                                    title="مشاهده پیام"
                                                >
                                                    <Eye size={14} style={{ marginLeft: '4px' }} />
                                                    مشاهده
                                                </AdminButton>
                                                <AdminButton
                                                    variant="delete"
                                                    onClick={() => setDeleteTarget(msg)}
                                                    title="حذف پیام"
                                                >
                                                    <Trash2 size={14} style={{ marginLeft: '4px' }} />
                                                    حذف
                                                </AdminButton>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                    </AdminTable>
                )}

                {/* ── Lazy Load Sentinel & Load More Button ───────────────── */}
                <AdminLazyLoad
                    sentinelRef={sentinelRef}
                    hasMore={hasMore}
                    isLoading={isLoadingMore}
                    error={loadError}
                    onLoadMore={loadMoreMessages}
                    currentCount={messages.length}
                    totalCount={totalMessages}
                    itemLabel="پیام"
                />
            </AdminTableContainer>

            {/* ─── Delete Confirmation Modal ────────────────────────────── */}
            {deleteTarget && (
                <div className={styles.confirmOverlay} onClick={() => !isDeleting && setDeleteTarget(null)}>
                    <div className={styles.confirmBox} onClick={(e) => e.stopPropagation()}>
                        <h3>حذف پیام تماس</h3>
                        <p>
                            آیا از حذف پیام ارسال شده از طرف <strong>«{deleteTarget.name}»</strong> با موضوع <strong>«{deleteTarget.subject || 'بدون موضوع'}»</strong> اطمینان دارید؟
                            این عمل غیرقابل بازگشت است.
                        </p>
                        <div className={styles.confirmBox__buttons}>
                            <AdminButton
                                variant="default"
                                onClick={() => setDeleteTarget(null)}
                                disabled={isDeleting}
                            >
                                انصراف
                            </AdminButton>
                            <AdminButton
                                variant="delete"
                                onClick={() => handleDeleteMessage(deleteTarget.documentId)}
                                disabled={isDeleting}
                            >
                                {isDeleting ? 'در حال حذف...' : 'بله، حذف کن'}
                            </AdminButton>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── Toast Notifications ───────────────────────────────────── */}
            <div className={styles.toastContainer} aria-live="polite">
                {toasts.map((t) => (
                    <div
                        key={t.id}
                        className={`${styles.toast} ${styles[`toast--${t.type}`]}`}
                        role="alert"
                    >
                        <span>{TOAST_ICONS[t.type]}</span>
                        {t.message}
                    </div>
                ))}
            </div>

            {/* ─── Message Detail Read Modal ────────────────────────────── */}
            {selectedMessage && (
                <MessageReadModal
                    isOpen={!!selectedMessage}
                    onClose={() => setSelectedMessage(null)}
                    message={selectedMessage}
                    onUpdateMessage={(updatedFields) => {
                        setMessages((prev) =>
                            prev.map((m) =>
                                m.documentId === selectedMessage.documentId ? { ...m, ...updatedFields } : m
                            )
                        );
                        setSelectedMessage((prev) =>
                            prev ? { ...prev, ...updatedFields } : null
                        );
                        addToast('پیام و وضعیت آن با موفقیت بروزرسانی شد', 'success');
                    }}
                    onDelete={(id) => {
                        // Close info modal and open confirm delete modal
                        setDeleteTarget(selectedMessage);
                        setSelectedMessage(null);
                    }}
                />
            )}
        </>
    );
}
