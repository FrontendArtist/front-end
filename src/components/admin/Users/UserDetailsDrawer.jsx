'use client';

import { useState, useEffect } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import styles from './Users.module.scss';
import UserCommentItem from './UserCommentItem';
import AdminBadge from '../Shared/AdminBadge';

import { fetchUserDetails } from '@/lib/client/admin/usersClient';
import { formatPersianDateSafe } from '@/lib/admin/formatPersianDate';
import { getFinancialStatusConfig } from '@/lib/admin/orderTracking';

const formatNumber = (val) => new Intl.NumberFormat('fa-IR').format(Number(val) || 0);

export default function UserDetailsDrawer({ userId, onClose }) {
    const [activeTab, setActiveTab] = useState('info'); // 'info' | 'purchases' | 'comments'
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchDetails = async () => {
            setLoading(true);
            setError(null);
            try {
                const data = await fetchUserDetails(userId);
                setUser(data);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        if (userId) {
            setActiveTab('info');
            fetchDetails();
        }
    }, [userId]);

    // Handle Comment Update Locally without fetching all details again
    const handleCommentUpdated = (commentId, changes) => {
        setUser(prev => ({
            ...prev,
            comments: prev.comments.map(c =>
                c.id === commentId ? { ...c, ...changes } : c
            )
        }));
    };

    const handleCommentDeleted = (commentId) => {
        setUser(prev => ({
            ...prev,
            comments: prev.comments.filter(c => c.id !== commentId),
            commentsTotal: Math.max((prev.commentsTotal ?? prev.comments.length) - 1, 0),
        }));
    };

    const fullName = user ? [user.firstName, user.lastName].filter(Boolean).join(' ').trim() : '';
    const commentsBadgeCount = user?.commentsTotal ?? user?.comments?.length ?? 0;

    return (
        <div className={styles.drawerBackdrop} onClick={onClose} role="dialog" aria-modal="true">
            <div className={styles.drawer} onClick={e => e.stopPropagation()}>
                <div className={styles.drawerHeader}>
                    <h2>پروفایل کاربر</h2>
                    <button onClick={onClose} aria-label="بستن">✕</button>
                </div>

                <div className={styles.tabs}>
                    <button
                        className={`${styles.tabBtn} ${activeTab === 'info' ? styles['tabBtn--active'] : ''}`}
                        onClick={() => setActiveTab('info')}
                    >
                        اطلاعات
                    </button>
                    <button
                        className={`${styles.tabBtn} ${activeTab === 'purchases' ? styles['tabBtn--active'] : ''}`}
                        onClick={() => setActiveTab('purchases')}
                    >
                        خریدها
                    </button>
                    <button
                        className={`${styles.tabBtn} ${activeTab === 'comments' ? styles['tabBtn--active'] : ''}`}
                        onClick={() => setActiveTab('comments')}
                    >
                        نظرات
                        {commentsBadgeCount > 0 && ` (${formatNumber(commentsBadgeCount)})`}
                    </button>
                </div>

                <div className={styles.drawerContent}>
                    {loading && <div className={styles.loading}>در حال بارگذاری اطلاعات...</div>}

                    {error && <div className={styles.drawerError}>⚠️ {error}</div>}

                    {!loading && !error && user && (
                        <>
                            {/* TAB: INFO */}
                            {activeTab === 'info' && (
                                <div className={styles.infoGrid}>
                                    <div className={styles.infoRow}>
                                        <span>نام و نام خانوادگی:</span>
                                        <span>{fullName || '—'}</span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>نام کاربری:</span>
                                        <span>{user.username}</span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>ایمیل:</span>
                                        <span dir="ltr">{user.email}</span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>شماره موبایل:</span>
                                        <span className={styles.inlineGroup}>
                                            <span dir="ltr">{user.phoneNumber}</span>
                                            {user.phoneNumber && user.phoneNumber !== '—' && (
                                                user.isMobileVerified ? (
                                                    <CheckCircle2
                                                        size={16}
                                                        className={styles.verifiedIcon}
                                                        title="موبایل تأیید شده"
                                                        aria-label="موبایل تأیید شده"
                                                    />
                                                ) : (
                                                    <XCircle
                                                        size={16}
                                                        className={styles.unverifiedIcon}
                                                        title="موبایل تأیید نشده"
                                                        aria-label="موبایل تأیید نشده"
                                                    />
                                                )
                                            )}
                                        </span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>نقش:</span>
                                        <span>{user.role || 'نامشخص'}</span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>وضعیت حساب:</span>
                                        <span className={user.blocked ? styles.statusBlocked : styles.statusActive}>
                                            {user.blocked ? 'مسدود' : 'فعال'}
                                        </span>
                                    </div>
                                    <div className={styles.infoRow}>
                                        <span>تاریخ عضویت:</span>
                                        <span>{formatPersianDateSafe(user.createdAt, { dateStyle: 'long', timeStyle: 'short' })}</span>
                                    </div>
                                </div>
                            )}

                            {/* TAB: PURCHASES */}
                            {activeTab === 'purchases' && (
                                <div>
                                    {/* سفارش‌های سامانه مالی (ByeMoney) */}
                                    <div className={styles.purchaseSection}>
                                        <h3>سفارش‌های سامانه مالی ({formatNumber(user.byeMoneyOrders?.length || 0)})</h3>
                                        {user.byeMoneyOrdersError && (
                                            <div className={styles.refreshNotice} role="alert">
                                                <span>⚠️ {user.byeMoneyOrdersError}</span>
                                            </div>
                                        )}
                                        {user.byeMoneyOrders?.length > 0 ? (
                                            user.byeMoneyOrders.map(o => {
                                                const finCfg = getFinancialStatusConfig(o.financialStatus);
                                                return (
                                                    <div key={o.orderId} className={styles.card}>
                                                        <div className={styles.cardHeader}>
                                                            <h4>سفارش #{o.shortOrderNumber || o.orderId}</h4>
                                                            <span className={styles.cardDate}>
                                                                {formatPersianDateSafe(o.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}
                                                            </span>
                                                        </div>
                                                        <div className={styles.meta}>
                                                            <AdminBadge text={finCfg.label} variant={finCfg.variant} />
                                                            <span>{formatNumber(o.totalPrice)} {o.currency || 'نور'}</span>
                                                        </div>
                                                        {o.items?.length > 0 ? (
                                                            <ul className={styles.cardItemsList}>
                                                                {o.items.map((it) => (
                                                                    <li key={it.id}>
                                                                        {it.title}
                                                                        {it.quantity > 1 && ` (×${formatNumber(it.quantity)})`}
                                                                        {it.amountInNoor !== null && it.amountInNoor !== undefined && (
                                                                            <span className={styles.mutedText}> — {formatNumber(it.amountInNoor)} نور</span>
                                                                        )}
                                                                    </li>
                                                                ))}
                                                            </ul>
                                                        ) : o.itemCount > 0 ? (
                                                            <div className={styles.cardSubtext}>
                                                                {formatNumber(o.itemCount)} آیتم
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                );
                                            })
                                        ) : !user.byeMoneyOrdersError ? (
                                            <div className={styles.empty}>هیچ سفارشی در سامانه مالی ثبت نشده است.</div>
                                        ) : null}
                                    </div>

                                    {/* سفارش‌های قدیمی فروشگاه (Strapi) */}
                                    <div className={styles.purchaseSection}>
                                        <h3>سفارشات قدیمی فروشگاه ({formatNumber(user.orders?.length || 0)})</h3>
                                        {user.orders?.length > 0 ? (
                                            user.orders.map(o => (
                                                <div key={o.id} className={styles.card}>
                                                    <div className={styles.cardHeader}>
                                                        <h4>سفارش #{o.id}</h4>
                                                        <span className={styles.cardDate}>
                                                            {formatPersianDateSafe(o.createdAt, { dateStyle: 'medium' })}
                                                        </span>
                                                    </div>
                                                    <div className={styles.meta}>
                                                        <div className={styles.inlineGroup}>
                                                            <AdminBadge status={o.paymentStatus} />
                                                            {o.orderStatus && (
                                                                <AdminBadge text={o.orderStatus} variant="default" />
                                                            )}
                                                        </div>
                                                        <span>{formatNumber(o.totalPrice)} {o.currency || 'تومان'}</span>
                                                    </div>
                                                    {o.items?.length > 0 && (
                                                        <ul className={styles.cardItemsList}>
                                                            {o.items.map((it) => (
                                                                <li key={it.id}>
                                                                    {it.title}
                                                                    {it.quantity > 1 && ` (×${formatNumber(it.quantity)})`}
                                                                </li>
                                                            ))}
                                                        </ul>
                                                    )}
                                                </div>
                                            ))
                                        ) : (
                                            <div className={styles.empty}>هیچ سفارش قدیمی ثبت نشده است.</div>
                                        )}
                                    </div>

                                    {/* دسترسی‌های فعال دوره‌ها و فصل‌ها */}
                                    <div className={styles.purchaseSection}>
                                        <h3>
                                            دسترسی‌های فعال دوره‌ها و فصل‌ها (
                                            {formatNumber((user.courses?.length || 0) + (user.enrolledChapters?.length || 0))}
                                            )
                                        </h3>
                                        {user.courses?.length > 0 || user.enrolledChapters?.length > 0 ? (
                                            <>
                                                {user.courses?.map(c => (
                                                    <div key={`course-${c.id}`} className={styles.card}>
                                                        <div className={styles.meta}>
                                                            <h4 className={styles.cardTitleReset}>{c.title}</h4>
                                                            <AdminBadge text="دوره کامل" variant="success" />
                                                        </div>
                                                    </div>
                                                ))}
                                                {user.enrolledChapters?.map(ch => (
                                                    <div key={`chapter-${ch.id}-${ch.integrationId || ''}`} className={styles.card}>
                                                        <div className={styles.meta}>
                                                            <div>
                                                                <h4 className={styles.cardTitleReset}>{ch.title}</h4>
                                                                {ch.courseTitle && (
                                                                    <div className={styles.cardSubtext}>
                                                                        دوره: {ch.courseTitle}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <AdminBadge text="فصل" variant="warning" />
                                                        </div>
                                                    </div>
                                                ))}
                                            </>
                                        ) : (
                                            <div className={styles.empty}>هیچ دوره یا فصلی فعال نشده است.</div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* TAB: COMMENTS */}
                            {activeTab === 'comments' && (
                                <div>
                                    {user.commentsTotal > (user.comments?.length || 0) && (
                                        <div className={styles.refreshNotice}>
                                            <span>
                                                نمایش {formatNumber(user.comments.length)} نظر آخر از {formatNumber(user.commentsTotal)} نظر
                                            </span>
                                        </div>
                                    )}
                                    {user.comments?.length > 0 ? (
                                        user.comments.map(comment => (
                                            <UserCommentItem
                                                key={comment.id}
                                                comment={comment}
                                                onUpdate={(changes) => handleCommentUpdated(comment.id, changes)}
                                                onDelete={() => handleCommentDeleted(comment.id)}
                                            />
                                        ))
                                    ) : (
                                        <div className={styles.purchaseSection}>
                                            <div className={styles.empty}>این کاربر هیچ نظری ثبت نکرده است.</div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
