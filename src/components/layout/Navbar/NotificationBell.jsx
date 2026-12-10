'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { useOrderNotifications } from '@/hooks/useOrderNotifications';
import styles from './NotificationBell.module.scss';

export default function NotificationBell() {
    const { status } = useSession();
    const { notifications, unreadCount, markAsRead, markAllAsRead } = useOrderNotifications();
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef(null);

    // بستن دراپ‌داون با کلیک بیرون
    useEffect(() => {
        if (!isOpen) return;

        const handleClickOutside = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('touchstart', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('touchstart', handleClickOutside);
        };
    }, [isOpen]);

    // فقط در صورتی که کاربر لاگین کرده باشد و حداقل یک اعلان خوانده‌نشده داشته باشد (یا دراپ‌داون باز باشد)، زنگوله نمایش داده می‌شود
    if (status !== 'authenticated' || (unreadCount === 0 && !isOpen)) {
        return null;
    }

    const toggleOpen = () => {
        setIsOpen((prev) => !prev);
    };

    const handleNotificationClick = (n) => {
        markAsRead(n.id);
        setIsOpen(false);
    };

    const formatDate = (dateString) => {
        if (!dateString) return '';
        try {
            return new Intl.DateTimeFormat('fa-IR', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
            }).format(new Date(dateString));
        } catch {
            return '';
        }
    };

    return (
        <div className={styles.notificationContainer} ref={containerRef}>
            <button
                type="button"
                className={`${styles.iconButton} ${isOpen ? styles.active : ''}`}
                onClick={toggleOpen}
                title="اعلان‌ها"
                aria-label="اعلان‌ها"
                aria-expanded={isOpen}
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>

                {unreadCount > 0 && (
                    <span className={styles.badge}>
                        {new Intl.NumberFormat('fa-IR').format(unreadCount)}
                    </span>
                )}
            </button>

            {isOpen && (
                <div className={styles.dropdown}>
                    <div className={styles.dropdownHeader}>
                        <div className={styles.headerTitle}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                            </svg>
                            <span>اعلان‌ها</span>
                            {unreadCount > 0 && (
                                <span className={styles.unreadTag}>
                                    {new Intl.NumberFormat('fa-IR').format(unreadCount)} جدید
                                </span>
                            )}
                        </div>

                        {unreadCount > 0 && (
                            <button
                                type="button"
                                className={styles.markAllBtn}
                                onClick={markAllAsRead}
                            >
                                خوانده شد همه
                            </button>
                        )}
                    </div>

                    <div className={styles.list}>
                        {notifications.length === 0 ? (
                            <div className={styles.emptyState}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                    <circle cx="12" cy="12" r="10" />
                                    <path d="m9 12 2 2 4-4" />
                                </svg>
                                <p>هیچ اعلان جدیدی وجود ندارد</p>
                            </div>
                        ) : (
                            notifications.map((n) => {
                                const isRejected = n.type === 'rejected' || n.type === 'canceled';
                                const isPaymentFailed = n.type === 'payment_failed';
                                const isPendingVerification = n.type === 'pending_verification';
                                const isShipped = n.type === 'shipped';
                                const isDelivered = n.type === 'delivered';
                                const isRefunded = n.type === 'refunded';
                                const isOrderStatus = n.type === 'order_status';
                                const isMentor = n.type === 'mentor_reply';
                                const isSupport = n.type === 'support_reply';

                                let itemTypeClass = '';
                                let iconTypeClass = '';
                                let dotTypeClass = '';

                                if (isRejected) {
                                    itemTypeClass = styles.rejectedItem;
                                    iconTypeClass = styles.rejectedIcon;
                                    dotTypeClass = styles.rejectedDot;
                                } else if (isPaymentFailed) {
                                    itemTypeClass = styles.paymentFailedItem;
                                    iconTypeClass = styles.paymentFailedIcon;
                                    dotTypeClass = styles.paymentFailedDot;
                                } else if (isPendingVerification) {
                                    itemTypeClass = styles.pendingItem;
                                    iconTypeClass = styles.pendingIcon;
                                    dotTypeClass = styles.pendingDot;
                                } else if (isShipped) {
                                    itemTypeClass = styles.shippedItem;
                                    iconTypeClass = styles.shippedIcon;
                                    dotTypeClass = styles.shippedDot;
                                } else if (isDelivered) {
                                    itemTypeClass = styles.deliveredItem;
                                    iconTypeClass = styles.deliveredIcon;
                                    dotTypeClass = styles.deliveredDot;
                                } else if (isRefunded) {
                                    itemTypeClass = styles.refundedItem;
                                    iconTypeClass = styles.refundedIcon;
                                    dotTypeClass = styles.refundedDot;
                                } else if (isOrderStatus) {
                                    itemTypeClass = styles.orderStatusItem;
                                    iconTypeClass = styles.orderStatusIcon;
                                    dotTypeClass = styles.orderStatusDot;
                                } else if (isMentor) {
                                    itemTypeClass = styles.mentorItem;
                                    iconTypeClass = styles.mentorIcon;
                                    dotTypeClass = styles.mentorDot;
                                } else if (isSupport) {
                                    itemTypeClass = styles.supportItem;
                                    iconTypeClass = styles.supportIcon;
                                    dotTypeClass = styles.supportDot;
                                }

                                return (
                                    <Link
                                        key={n.id}
                                        href={n.link}
                                        className={`${styles.item} ${!n.isRead ? styles.unread : ''} ${itemTypeClass}`}
                                        onClick={() => handleNotificationClick(n)}
                                    >
                                        <div className={`${styles.itemIcon} ${iconTypeClass}`}>
                                            {isRejected ? (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <circle cx="12" cy="12" r="10" />
                                                    <line x1="15" y1="9" x2="9" y2="15" />
                                                    <line x1="9" y1="9" x2="15" y2="15" />
                                                </svg>
                                            ) : isPaymentFailed ? (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                                                    <line x1="12" y1="9" x2="12" y2="13" />
                                                    <line x1="12" y1="17" x2="12.01" y2="17" />
                                                </svg>
                                            ) : isPendingVerification ? (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <circle cx="12" cy="12" r="10" />
                                                    <polyline points="12 6 12 12 16 14" />
                                                </svg>
                                            ) : isShipped ? (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <rect x="1" y="3" width="15" height="13" />
                                                    <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                                                    <circle cx="5.5" cy="18.5" r="2.5" />
                                                    <circle cx="18.5" cy="18.5" r="2.5" />
                                                </svg>
                                            ) : isRefunded ? (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <polyline points="1 4 1 10 7 10" />
                                                    <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                                                </svg>
                                            ) : isOrderStatus ? (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <circle cx="12" cy="12" r="10" />
                                                    <line x1="12" y1="16" x2="12" y2="12" />
                                                    <line x1="12" y1="8" x2="12.01" y2="8" />
                                                </svg>
                                            ) : isMentor ? (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                                                    <path d="M6 12v5c3 3 9 3 12 0v-5" />
                                                </svg>
                                            ) : isSupport ? (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                                                </svg>
                                            ) : (
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <polyline points="20 6 9 17 4 12" />
                                                </svg>
                                            )}
                                        </div>
                                        <div className={styles.itemContent}>
                                            <div className={styles.itemTop}>
                                                <h4 className={styles.itemTitle}>{n.title}</h4>
                                                <button
                                                    type="button"
                                                    className={styles.itemDismissBtn}
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        markAsRead(n.id);
                                                    }}
                                                    title="حذف این اعلان"
                                                    aria-label="حذف این اعلان"
                                                >
                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                        <line x1="18" y1="6" x2="6" y2="18" />
                                                        <line x1="6" y1="6" x2="18" y2="18" />
                                                    </svg>
                                                </button>
                                            </div>
                                            <p className={styles.itemMessage}>{n.message}</p>
                                            {n.hint && (
                                                <div className={styles.itemHint}>
                                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                        <circle cx="12" cy="12" r="10" />
                                                        <line x1="12" y1="16" x2="12" y2="12" />
                                                        <line x1="12" y1="8" x2="12.01" y2="8" />
                                                    </svg>
                                                    <span>{n.hint}</span>
                                                </div>
                                            )}
                                            {n.date && (
                                                <span className={styles.itemTime}>{formatDate(n.date)}</span>
                                            )}
                                        </div>
                                    </Link>
                                );
                            })
                        )}
                    </div>

                    <div className={styles.dropdownFooter}>
                        <Link
                            href="/profile/messages"
                            className={styles.footerLink}
                            onClick={() => setIsOpen(false)}
                        >
                            پیام‌های من ←
                        </Link>
                        <span className={styles.footerDivider}>•</span>
                        <Link
                            href="/profile/orders"
                            className={styles.footerLink}
                            onClick={() => setIsOpen(false)}
                        >
                            سفارش‌های من ←
                        </Link>
                    </div>
                </div>
            )}
        </div>
    );
}
