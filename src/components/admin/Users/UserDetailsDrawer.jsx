'use client';

import { useState, useEffect, useCallback } from 'react';
import { User, ShoppingBag, MessageSquare, BookOpen } from 'lucide-react';
import AdminDrawer, {
    AdminDrawerCard,
    AdminDrawerFields,
    AdminDrawerField,
    AdminDrawerProfile,
    AdminDrawerEmpty,
} from '../Shared/AdminDrawer';
import AdminBadge from '../Shared/AdminBadge';
import UserCommentItem from './UserCommentItem';
import styles from './Users.module.scss';
import { fetchUserDetails } from '@/lib/client/admin/usersClient';

const formatPrice = (amount) =>
    `${new Intl.NumberFormat('fa-IR').format(Number(amount) || 0)} تومان`;

const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
        return new Intl.DateTimeFormat('fa-IR', {
            dateStyle: 'long',
            timeStyle: 'short',
        }).format(new Date(dateStr));
    } catch {
        return '—';
    }
};

export default function UserDetailsDrawer({ userId, onClose }) {
    const [activeTab, setActiveTab] = useState('info'); // 'info' | 'purchases' | 'comments'
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const loadDetails = useCallback(async () => {
        if (!userId) return;
        setLoading(true);
        setError(null);
        try {
            const data = await fetchUserDetails(userId);
            setUser(data);
        } catch (err) {
            setError(err.message || 'خطا در دریافت اطلاعات کاربر');
        } finally {
            setLoading(false);
        }
    }, [userId]);

    useEffect(() => {
        loadDetails();
    }, [loadDetails]);

    // Handle Comment Update Locally without fetching all details again
    const handleCommentUpdated = (commentId, changes) => {
        setUser((prev) =>
            prev
                ? {
                      ...prev,
                      comments: (prev.comments || []).map((c) =>
                          c.id === commentId ? { ...c, ...changes } : c
                      ),
                  }
                : prev
        );
    };

    const handleCommentDeleted = (commentId) => {
        setUser((prev) =>
            prev
                ? {
                      ...prev,
                      comments: (prev.comments || []).filter((c) => c.id !== commentId),
                  }
                : prev
        );
    };

    const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
    const drawerTitle = fullName || user?.username || 'پروفایل کاربر';

    const purchasesCount = (user?.courses?.length || 0) + (user?.orders?.length || 0);
    const commentsCount = user?.comments?.length || 0;

    const tabs = [
        { key: 'info', label: 'اطلاعات', icon: User },
        { key: 'purchases', label: 'خریدها', icon: ShoppingBag, count: purchasesCount },
        { key: 'comments', label: 'نظرات', icon: MessageSquare, count: commentsCount },
    ];

    const badges = user
        ? [
              user.role && { key: 'role', label: user.role === 'admin' ? 'مدیر' : 'کاربر', variant: user.role === 'admin' ? 'info' : 'neutral' },
              user.isMobileVerified && { key: 'mobile', label: 'موبایل تأیید شده', variant: 'success' },
              user.blocked && { key: 'blocked', label: 'مسدود', variant: 'danger' },
          ].filter(Boolean)
        : [];

    return (
        <AdminDrawer
            isOpen={Boolean(userId)}
            onClose={onClose}
            eyebrow="پروفایل کاربر"
            title={drawerTitle}
            onRefresh={loadDetails}
            refreshing={loading}
            closeLabel="بستن"
            badges={badges}
            tabs={tabs}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            loading={loading}
            loadingLabel="در حال دریافت اطلاعات کاربر"
            error={error}
            onRetry={loadDetails}
        >
            {user && (
                <>
                    {/* TAB: INFO */}
                    {activeTab === 'info' && (
                        <div className={styles.drawerSectionStack}>
                            <AdminDrawerProfile
                                name={drawerTitle}
                                subtitle={user.email || user.username}
                                ltrSubtitle={Boolean(user.email)}
                            />
                            <AdminDrawerCard title="اطلاعات حساب کاربری" icon={User}>
                                <AdminDrawerFields>
                                    <AdminDrawerField label="نام کاربری" ltr>
                                        {user.username || '—'}
                                    </AdminDrawerField>
                                    <AdminDrawerField label="ایمیل" ltr>
                                        {user.email || '—'}
                                    </AdminDrawerField>
                                    <AdminDrawerField label="شماره موبایل" ltr>
                                        {user.phoneNumber || '—'}
                                    </AdminDrawerField>
                                    <AdminDrawerField label="تاریخ عضویت">
                                        {formatDate(user.createdAt)}
                                    </AdminDrawerField>
                                </AdminDrawerFields>
                            </AdminDrawerCard>
                        </div>
                    )}

                    {/* TAB: PURCHASES */}
                    {activeTab === 'purchases' && (
                        <div className={styles.drawerSectionStack}>
                            <AdminDrawerCard
                                title={`دوره‌های ثبت‌نام شده (${user.courses?.length || 0})`}
                                icon={BookOpen}
                            >
                                {user.courses?.length > 0 ? (
                                    <div className={styles.drawerCardsList}>
                                        {user.courses.map((c) => (
                                            <div key={c.id} className={styles.card}>
                                                <h4>{c.title}</h4>
                                                <div className={styles.meta}>
                                                    <span>مبلغ: {formatPrice(c.price)}</span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <AdminDrawerEmpty message="هیچ دوره‌ای ثبت‌نام نشده است." />
                                )}
                            </AdminDrawerCard>

                            <AdminDrawerCard
                                title={`سفارشات فروشگاه (${user.orders?.length || 0})`}
                                icon={ShoppingBag}
                            >
                                {user.orders?.length > 0 ? (
                                    <div className={styles.drawerCardsList}>
                                        {user.orders.map((o) => (
                                            <div key={o.id} className={styles.card}>
                                                <h4>سفارش #{o.id}</h4>
                                                <div className={styles.meta}>
                                                    <AdminBadge status={o.paymentStatus} />
                                                    <span>{formatPrice(o.totalPrice)}</span>
                                                </div>
                                                {o.items?.length > 0 && (
                                                    <div className={styles.cardSubtext}>
                                                        {o.items.length} آیتم خریداری شده
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <AdminDrawerEmpty message="هیچ سفارشی ثبت نشده است." />
                                )}
                            </AdminDrawerCard>
                        </div>
                    )}

                    {/* TAB: COMMENTS */}
                    {activeTab === 'comments' && (
                        <div className={styles.drawerSectionStack}>
                            {user.comments?.length > 0 ? (
                                user.comments.map((comment) => (
                                    <UserCommentItem
                                        key={comment.id}
                                        comment={comment}
                                        onUpdate={(changes) => handleCommentUpdated(comment.id, changes)}
                                        onDelete={() => handleCommentDeleted(comment.id)}
                                    />
                                ))
                            ) : (
                                <AdminDrawerEmpty message="این کاربر هیچ نظری ثبت نکرده است." />
                            )}
                        </div>
                    )}
                </>
            )}
        </AdminDrawer>
    );
}
