'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import UserDetailsDrawer from './UserDetailsDrawer';
import AdminSearch from '../Shared/AdminSearch';
import { AdminTableContainer, AdminTable, AdminToolbar } from '../Shared/AdminTable';
import AdminBadge from '../Shared/AdminBadge';
import AdminButton from '../Shared/AdminButton';
import { AdminTabs } from '../Shared/AdminTabs';
import { AdminEmptyState } from '../Shared/AdminStates';
import AdminLazyLoad from '../Shared/AdminLazyLoad';
import { useAdminLazyLoad } from '../Shared/useAdminLazyLoad';
import { fetchAdminUsers } from '@/lib/client/admin/usersClient';
import { triggerLightUpdate } from '@/store/useLightStore';
import { getConversionRateWithByeMoney } from '@/lib/byeMoneyApi';
import { getAdminBatchBalances } from '@/lib/admin/adminByeMoneyClient';
import Can from '@/components/admin/Permissions/Can';
import { ADMIN_PERMISSIONS } from '@/config/adminPermissions';
import AdminAssistedTopUpModal from './AdminAssistedTopUpModal/AdminAssistedTopUpModal';
import AdminNoorGiftModal from './AdminNoorGiftModal/AdminNoorGiftModal';
import CreateUserModal from './CreateUserModal/CreateUserModal';
import CreateNoorWithdrawalModal from '@/components/admin/NoorWithdrawals/CreateNoorWithdrawalModal';
import { UserPlus, Banknote, Gift, X, AlertCircle, Eye, CreditCard, Users } from 'lucide-react';
import styles from './Users.module.scss';

const ROLE_OPTIONS = [
    { value: 'all', label: 'همه نقش‌ها' },
    { value: 'user', label: 'کاربر عادی' },
    { value: 'admin', label: 'مدیر سیستم' },
];

function LightCell({ user }) {
    const isGiftKnown =
        user.giftBalance !== undefined &&
        user.giftBalance !== null &&
        !Number.isNaN(Number(user.giftBalance));
    const giftAmount = isGiftKnown ? Number(user.giftBalance) : 0;
    const hasGift = giftAmount > 0;

    const isBalanceKnown = user.noorBalance !== null && user.noorBalance !== undefined;
    const unknownTitle = 'موجودی نامشخص است؛ دسترسی مشاهدهٔ موجودی (Wallet.View) ندارید یا استعلام ناموفق بود.';

    // noorBalance موجودی کل (عادی + هدیه) از بای‌مانی است؛ سهم عادی = کل − هدیه
    const regularAmount = isBalanceKnown ? Math.max(Number(user.noorBalance) - giftAmount, 0) : null;
    const lightFormatted = isBalanceKnown
        ? new Intl.NumberFormat('fa-IR').format(regularAmount)
        : 'نامشخص';

    const giftFormatted = isGiftKnown
        ? new Intl.NumberFormat('fa-IR').format(giftAmount)
        : 'نامشخص';

    return (
        <div className={styles.lightCellWrap} title={isBalanceKnown ? undefined : unknownTitle}>
            <div className={styles.lightRow}>
                <span className={styles.lightLabel}>عادی:</span>
                <span className={styles.lightValue}>{lightFormatted}</span>
            </div>
            <div className={`${styles.giftRow} ${hasGift ? styles['giftRow--active'] : styles['giftRow--empty']}`}>
                <span className={styles.giftLabel}>هدیه:</span>
                <span className={styles.giftValue}>
                    {hasGift && <Gift size={12} className={styles.giftIcon} aria-hidden="true" />}
                    {giftFormatted}
                </span>
            </div>
        </div>
    );
}

export default function UsersTable({ initialUsers = [], initialMeta = null }) {
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');
    const [isSearching, setIsSearching] = useState(false);
    const [searchError, setSearchError] = useState(null);
    const hasActiveFilterRef = useRef(false);

    const fetchMoreUsers = useCallback(
        ({ start, limit }) =>
            fetchAdminUsers({
                start,
                limit,
                search: debouncedSearch,
                role: roleFilter,
            }),
        [debouncedSearch, roleFilter]
    );

    // ── Lazy Loading State ───────────────────────────────────────────────────
    const {
        items: usersList,
        setItems: setUsersList,
        total: totalUsers,
        setTotal,
        hasMore,
        setHasMore,
        isLoading: isLoadingMore,
        loadError,
        loadMore: loadMoreUsers,
        sentinelRef,
    } = useAdminLazyLoad({
        initialItems: initialUsers,
        initialMeta,
        fetchFn: fetchMoreUsers,
        chunkSize: 20,
        idKey: 'id',
    });

    const [selectedUserId, setSelectedUserId] = useState(null);
    const [assistedTopUpUser, setAssistedTopUpUser] = useState(null);
    const [conversionRate, setConversionRate] = useState(null);
    const [showCreateUserModal, setShowCreateUserModal] = useState(false);

    // مدیریت انتخاب چندگانه و هدیه نور
    const [selectedDocIds, setSelectedDocIds] = useState(new Set());
    const [showGiftModal, setShowGiftModal] = useState(false);
    const [giftModalUsers, setGiftModalUsers] = useState([]);
    const [withdrawalUser, setWithdrawalUser] = useState(null);
    const [refreshNotice, setRefreshNotice] = useState(null);

    // پاک‌سازی خودکار پیام اعلان بعد از ۴ ثانیه
    useEffect(() => {
        if (!refreshNotice) return;
        const timer = setTimeout(() => {
            setRefreshNotice(null);
        }, 4000);
        return () => clearTimeout(timer);
    }, [refreshNotice]);

    // پیش‌بارگذاری نرخ رسمی تبدیل از دیتابیس بای‌مانی جهت استفاده در مودال شارژ
    useEffect(() => {
        let isMounted = true;

        getConversionRateWithByeMoney()
            .then((res) => {
                if (isMounted && res.success && res.rialPerNoor > 0) {
                    setConversionRate(res.rialPerNoor);
                }
            })
            .catch(() => { });

        return () => {
            isMounted = false;
        };
    }, []);

    // تأخیر ۳۵۰ میلی‌ثانیه‌ای برای جستجوی متنی
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchQuery.trim());
        }, 350);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    // واکشی سروری هنگام تغییر عبارت جستجو یا فیلتر نقش
    useEffect(() => {
        const isDefault = !debouncedSearch && roleFilter === 'all';

        if (isDefault) {
            if (hasActiveFilterRef.current) {
                hasActiveFilterRef.current = false;
                setSearchError(null);
                setIsSearching(false);
                setUsersList(initialUsers);
                const initTotal = initialMeta?.pagination?.total ?? initialUsers.length;
                setTotal(initTotal);
                const initLimit = initialMeta?.pagination?.limit ?? 50;
                setHasMore(initTotal > initialUsers.length || (!initialMeta?.pagination && initialUsers.length >= initLimit));
            }
            return;
        }

        hasActiveFilterRef.current = true;
        const controller = new AbortController();
        setIsSearching(true);
        setSearchError(null);

        fetchAdminUsers({
            start: 0,
            limit: 50,
            search: debouncedSearch,
            role: roleFilter,
            signal: controller.signal,
        })
            .then((res) => {
                if (controller.signal.aborted) return;
                const nextItems = res?.data || [];
                const nextTotal = res?.meta?.pagination?.total ?? nextItems.length;
                setUsersList(nextItems);
                setTotal(nextTotal);
                setHasMore(nextItems.length < nextTotal);
            })
            .catch((err) => {
                if (err?.name === 'AbortError' || controller.signal.aborted) return;
                setSearchError(err?.message || 'خطا در جستجوی کاربران');
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setIsSearching(false);
                }
            });

        return () => controller.abort();
    }, [debouncedSearch, roleFilter, initialUsers, initialMeta, setUsersList, setTotal, setHasMore]);

    // کاربرانی که در دید فعلی دارای documentId معتبر هستند
    const eligibleUsersInPage = useMemo(
        () => usersList.filter((u) => Boolean(u.documentId)),
        [usersList]
    );

    const isAllCurrentPageSelected =
        eligibleUsersInPage.length > 0 &&
        eligibleUsersInPage.every((u) => selectedDocIds.has(u.documentId));

    const handleToggleSelectAll = () => {
        setSelectedDocIds((prev) => {
            const next = new Set(prev);
            if (isAllCurrentPageSelected) {
                eligibleUsersInPage.forEach((u) => next.delete(u.documentId));
            } else {
                eligibleUsersInPage.forEach((u) => next.add(u.documentId));
            }
            return next;
        });
    };

    const handleToggleUser = (docId) => {
        if (!docId) return;
        setSelectedDocIds((prev) => {
            const next = new Set(prev);
            if (next.has(docId)) {
                next.delete(docId);
            } else {
                next.add(docId);
            }
            return next;
        });
    };

    const handleClearSelection = () => {
        setSelectedDocIds(new Set());
    };

    const handleOpenBulkGiftModal = () => {
        const selected = usersList.filter((u) => selectedDocIds.has(u.documentId));
        if (selected.length === 0) {
            setRefreshNotice('هیچ کاربری برای دریافت هدیه انتخاب نشده است. لطفاً ابتدا کاربر(ان) مورد نظر را انتخاب کنید.');
            return;
        }
        setRefreshNotice(null);
        setGiftModalUsers(selected);
        setShowGiftModal(true);
    };

    const handleOpenSingleGiftModal = (user) => {
        setGiftModalUsers([user]);
        setShowGiftModal(true);
    };

    // بازخوانی دسته‌جمعی موجودی‌ها از بای‌مانی پس از هر عملیات مالی (بدون جمع محلی)
    const refreshAllBalances = async () => {
        const userIds = usersList.map((u) => u.documentId).filter(Boolean);
        if (userIds.length === 0) return;

        try {
            const batchRes = await getAdminBatchBalances({ userIds });
            if (batchRes.success) {
                setUsersList((prev) =>
                    prev.map((u) => {
                        const b = batchRes.balances?.[u.documentId];
                        const gb = batchRes.giftBalances?.[u.documentId];
                        return {
                            ...u,
                            noorBalance: b !== null && b !== undefined ? Number(b) : null,
                            giftBalance: gb !== null && gb !== undefined ? Number(gb) : null,
                            balanceUnavailable: false,
                        };
                    })
                );
                setRefreshNotice(null);
            } else {
                setRefreshNotice('به‌روزرسانی خودکار موجودی‌ها با خطا مواجه شد. لطفاً صفحه را تازه‌سازی کنید.');
            }
        } catch (err) {
            setRefreshNotice('خطا در به‌روزرسانی خودکار موجودی‌ها از سامانه مالی.');
        }
    };

    const headers = [
        <input
            key="select-all"
            type="checkbox"
            className={styles.checkboxInput}
            aria-label="انتخاب تمام کاربران این صفحه"
            checked={isAllCurrentPageSelected}
            onChange={handleToggleSelectAll}
            disabled={eligibleUsersInPage.length === 0}
        />,
        'شماره',
        'نام',
        'شماره موبایل',
        'نقش',
        'موجودی نور (عادی / هدیه)',
        'تاریخ عضویت',
        'عملیات',
    ];

    return (
        <AdminTableContainer>
            {refreshNotice && (
                <div className={styles.refreshNotice} role="status">
                    <div className={styles.noticeContent}>
                        <AlertCircle size={16} className={styles.noticeIcon} aria-hidden="true" />
                        <span>{refreshNotice}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setRefreshNotice(null)}
                        className={styles.noticeCloseBtn}
                        aria-label="بستن اعلان"
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                </div>
            )}

            {searchError && (
                <div className={`${styles.refreshNotice} ${styles['refreshNotice--error']}`} role="alert">
                    <div className={styles.noticeContent}>
                        <AlertCircle size={16} className={styles.noticeIcon} aria-hidden="true" />
                        <span>{searchError}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setSearchError(null)}
                        className={styles.noticeCloseBtn}
                        aria-label="بستن خطا"
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                </div>
            )}

            <div className={styles.tableTopBar}>
                <span className={styles.tableSummary}>
                    {isSearching
                        ? 'در حال جستجو...'
                        : `نمایش ${new Intl.NumberFormat('fa-IR').format(usersList.length)} از ${new Intl.NumberFormat('fa-IR').format(totalUsers ?? usersList.length)} کاربر`}
                </span>

                <div className={styles.tableTopActions}>
                    {selectedDocIds.size > 0 && (
                        <AdminButton
                            variant="secondary"
                            icon={X}
                            onClick={handleClearSelection}
                            title="لغو انتخاب تمام کاربران"
                        >
                            لغو انتخاب ({new Intl.NumberFormat('fa-IR').format(selectedDocIds.size)})
                        </AdminButton>
                    )}

                    <Can permission={ADMIN_PERMISSIONS.NOOR_GIFT}>
                        <AdminButton
                            variant="secondary"
                            icon={Gift}
                            onClick={handleOpenBulkGiftModal}
                            title="ثبت هدیه نور گروهی"
                        >
                            اهدای نور گروهی {selectedDocIds.size > 0 ? `(${new Intl.NumberFormat('fa-IR').format(selectedDocIds.size)})` : ''}
                        </AdminButton>
                    </Can>

                    <AdminButton
                        variant="primary"
                        icon={UserPlus}
                        onClick={() => setShowCreateUserModal(true)}
                    >
                        افزودن کاربر جدید
                    </AdminButton>
                </div>
            </div>

            <AdminToolbar className={styles.usersToolbar}>
                <AdminTabs
                    tabs={ROLE_OPTIONS.map((opt) => ({ id: opt.value, label: opt.label }))}
                    activeTab={roleFilter}
                    onChange={setRoleFilter}
                    ariaLabel="فیلتر بر اساس نقش"
                />
                <AdminSearch
                    placeholder="جستجو (نام، موبایل)..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onClear={() => {
                        setSearchQuery('');
                        setDebouncedSearch('');
                    }}
                    onSubmit={(val) => setDebouncedSearch(String(val ?? searchQuery).trim())}
                />
            </AdminToolbar>

            <AdminTable headers={headers} className={styles.responsiveTable}>
                {usersList.length > 0 ? (
                    usersList.map((user, index) => (
                        <tr key={user.documentId || user.id}>
                            <td data-label="انتخاب" className={styles.checkboxCol}>
                                <input
                                    type="checkbox"
                                    className={styles.checkboxInput}
                                    aria-label={`انتخاب ${user.username}`}
                                    checked={Boolean(user.documentId && selectedDocIds.has(user.documentId))}
                                    disabled={!user.documentId}
                                    onChange={() => handleToggleUser(user.documentId)}
                                />
                            </td>
                            <td data-label="شماره" className={styles.tabularCell}>
                                {new Intl.NumberFormat('fa-IR').format(index + 1)}
                            </td>
                            <td className={styles.mobileFullCell}>
                                <div className={styles.userIdentityCell}>
                                    <div className={styles.usernameText}>
                                        {[user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || '—'}
                                    </div>
                                    {Boolean(user.firstName || user.lastName) && user.username && user.username !== user.phoneNumber && (
                                        <div className={styles.userHandleText} dir="ltr">
                                            @{user.username}
                                        </div>
                                    )}
                                </div>
                            </td>
                            <td data-label="شماره موبایل" className={styles.phoneCell} dir="ltr">
                                {user.phoneNumber || '—'}
                            </td>
                            <td data-label="نقش">
                                <AdminBadge status={user.role} />
                            </td>
                            <td data-label="موجودی نور" className={styles.mobileFullRow}>
                                <LightCell user={user} />
                            </td>
                            <td data-label="تاریخ عضویت" className={styles.tabularCell}>
                                {new Intl.DateTimeFormat('fa-IR').format(new Date(user.createdAt))}
                            </td>
                            <td className={styles.mobileActionsCell}>
                                <div className={styles.actionBtnsWrap}>
                                    <AdminButton
                                        onClick={() => setSelectedUserId(user.id)}
                                        variant="secondary"
                                        size="sm"
                                        icon={Eye}
                                        title="مشاهده پروفایل کاربر"
                                    >
                                        مشاهده
                                    </AdminButton>
                                    <Can permission={ADMIN_PERMISSIONS.NOOR_GIFT}>
                                        <AdminButton
                                            onClick={() => handleOpenSingleGiftModal(user)}
                                            variant="secondary"
                                            size="sm"
                                            icon={Gift}
                                            title="ثبت هدیه نور برای این کاربر"
                                            disabled={!user.documentId}
                                        >
                                            هدیه نور
                                        </AdminButton>
                                    </Can>
                                    <Can permission={ADMIN_PERMISSIONS.NOOR_WITHDRAW}>
                                        <AdminButton
                                            onClick={() => setWithdrawalUser(user)}
                                            variant="secondary"
                                            size="sm"
                                            icon={Banknote}
                                            title="ثبت خروج نور برای این کاربر"
                                            disabled={!user.documentId}
                                        >
                                            خروج نور
                                        </AdminButton>
                                    </Can>
                                    <Can permission={ADMIN_PERMISSIONS.TOPUP_REVIEW}>
                                        <AdminButton
                                            onClick={() => setAssistedTopUpUser(user)}
                                            variant="secondary"
                                            size="sm"
                                            icon={CreditCard}
                                            title="ثبت شارژ کارت‌به‌کارت به‌نیابت از کاربر"
                                        >
                                            شارژ حساب
                                        </AdminButton>
                                    </Can>
                                </div>
                            </td>
                        </tr>
                    ))
                ) : (
                    <tr>
                        <td colSpan="8" className={styles.emptyTableCell}>
                            <AdminEmptyState
                                icon={Users}
                                title="کاربری یافت نشد"
                                description="با تغییر عبارت جستجو یا فیلتر نقش دوباره امتحان کنید."
                            />
                        </td>
                    </tr>
                )}
            </AdminTable>

            {/* ── Lazy Load Sentinel & Load More Button ───────────────── */}
            <AdminLazyLoad
                sentinelRef={sentinelRef}
                hasMore={hasMore}
                isLoading={isLoadingMore}
                error={loadError}
                onLoadMore={loadMoreUsers}
                currentCount={usersList.length}
                totalCount={totalUsers}
                itemLabel="کاربر"
            />

            {selectedUserId && (
                <UserDetailsDrawer
                    userId={selectedUserId}
                    onClose={() => setSelectedUserId(null)}
                />
            )}

            {assistedTopUpUser && (
                <AdminAssistedTopUpModal
                    user={assistedTopUpUser}
                    conversionRate={conversionRate}
                    onClose={() => setAssistedTopUpUser(null)}
                    onSuccess={async () => {
                        triggerLightUpdate();
                        await refreshAllBalances();
                    }}
                />
            )}

            {showGiftModal && (
                <AdminNoorGiftModal
                    users={giftModalUsers}
                    onClose={() => {
                        setShowGiftModal(false);
                        setGiftModalUsers([]);
                    }}
                    onSuccess={async () => {
                        await refreshAllBalances();
                    }}
                />
            )}

            {withdrawalUser && (
                <CreateNoorWithdrawalModal
                    user={withdrawalUser}
                    onClose={() => setWithdrawalUser(null)}
                    onSuccess={async () => {
                        setWithdrawalUser(null);
                        await refreshAllBalances();
                    }}
                />
            )}

            {showCreateUserModal && (
                <CreateUserModal
                    onClose={() => setShowCreateUserModal(false)}
                    onSuccess={(newUser) => {
                        setUsersList(prev => [newUser, ...prev]);
                    }}
                />
            )}
        </AdminTableContainer>
    );
}
