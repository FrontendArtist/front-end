'use client';

/**
 * @file ShippingManager.jsx
 * @description مدیریت مناطق و مبدأهای ارسال در پنل ادمین (I18 / SHIP-ADMIN-A).
 * تمام داده‌ها داینامیک از بای‌مانی (از طریق routeهای سروری Next) دریافت می‌شوند.
 * وضعیت فعال‌بودن، آمادگی عملیاتی، اطلاعات فرستنده و تنظیمات (hasSettings) مستقل نمایش داده می‌شوند.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Globe2, MapPin, Pencil, Plus, Power, RefreshCw, SlidersHorizontal, Truck, Users, X } from 'lucide-react';
import Can from '@/components/admin/Permissions/Can';
import { ADMIN_PERMISSIONS } from '@/config/adminPermissions';
import { usePermissions } from '@/context/PermissionsContext';
import {
    createAdminShippingOrigin,
    createAdminShippingRegion,
    listAdminShippingOrigins,
    listAdminShippingRegions,
    setAdminShippingOriginStatus,
    updateAdminShippingOrigin,
    updateAdminShippingRegion,
} from '@/lib/admin/adminByeMoneyClient';
import AdminBadge from '@/components/admin/Shared/AdminBadge';
import AdminButton from '@/components/admin/Shared/AdminButton';
import AdminConfirmDialog from '@/components/admin/Shared/AdminConfirmDialog';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminSearch from '@/components/admin/Shared/AdminSearch';
import AdminSelect from '@/components/admin/Shared/AdminSelect';
import { AdminEmptyState, AdminErrorState, AdminSkeleton } from '@/components/admin/Shared/AdminStates';
import { AdminTable, AdminTableContainer, AdminToolbar } from '@/components/admin/Shared/AdminTable';
import { AdminTabs } from '@/components/admin/Shared/AdminTabs';
import { AdminToastViewport, useAdminToast } from '@/components/admin/Shared/AdminToast';
import ShippingOriginDrawer from './ShippingOriginDrawer';
import ShippingOriginModal from './ShippingOriginModal';
import ShippingRegionModal from './ShippingRegionModal';
import ShippingRegionOperatorsModal from './ShippingRegionOperatorsModal';
import styles from './Shipping.module.scss';

const ORIGIN_HEADERS = [
    'مبدأ',
    'منطقه',
    'وضعیت',
    'آمادگی عملیاتی',
    'اطلاعات فرستنده',
    'تنظیمات ارسال',
    'عملیات',
];

const REGION_HEADERS = [
    'منطقه',
    'کد',
    'وضعیت',
    'کل مبدأها',
    'مبدأهای فعال',
    'عملیات',
];

const STATUS_FILTER_OPTIONS = [
    { value: 'all', label: 'همهٔ وضعیت‌ها' },
    { value: 'active', label: 'فعال' },
    { value: 'inactive', label: 'غیرفعال' },
];

const numberFormatter = new Intl.NumberFormat('fa-IR');

function renderSenderProfileCell(origin) {
    if (!origin.hasSenderProfile) {
        return <span className={styles.statusTextMuted}>ثبت نشده</span>;
    }

    const coordinatesText = origin.hasPickupCoordinates ? 'مختصات دارد' : 'بدون مختصات';

    if (origin.isSampleSenderProfile) {
        return (
            <div className={styles.cellStack}>
                <AdminBadge text="پروفایل نمونه" variant="warning" />
                <span className={styles.metaText}>{coordinatesText}</span>
            </div>
        );
    }

    return (
        <div className={styles.cellStack}>
            <span className={styles.statusText}>ثبت شده</span>
            <span className={styles.metaText}>{coordinatesText}</span>
        </div>
    );
}

export default function ShippingManager() {
    const [activeTab, setActiveTab] = useState('origins');
    const [regions, setRegions] = useState([]);
    const [origins, setOrigins] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [actionError, setActionError] = useState('');

    // فیلترها و جستجو (پس از هر به‌روزرسانی حفظ می‌شوند)
    const [regionFilter, setRegionFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');

    // وضعیت مودال‌ها و کشوی فرستنده/تنظیمات
    const [originModal, setOriginModal] = useState({ open: false, mode: 'create', origin: null });
    const [drawerOrigin, setDrawerOrigin] = useState(null);
    const [regionModal, setRegionModal] = useState({ open: false, mode: 'edit', region: null });
    const [operatorsRegion, setOperatorsRegion] = useState(null);
    const [statusTarget, setStatusTarget] = useState(null); // { origin, nextIsActive }
    const [statusSubmitting, setStatusSubmitting] = useState(false);
    const statusSubmittingRef = useRef(false);
    const loadSeqRef = useRef(0);

    const { hasPermission } = usePermissions();
    const canManage = hasPermission(ADMIN_PERMISSIONS.COURSES_MANAGE);
    const { toasts, toast, dismiss } = useAdminToast();

    const loadData = useCallback(async ({ silent = false } = {}) => {
        const reqSeq = ++loadSeqRef.current;
        if (!silent) {
            setLoading(true);
        }
        setError('');

        const [regionsRes, originsRes] = await Promise.all([
            listAdminShippingRegions(),
            listAdminShippingOrigins(),
        ]);

        if (reqSeq !== loadSeqRef.current) {
            return false;
        }

        if (!regionsRes.success || !originsRes.success) {
            const messages = [];
            if (!regionsRes.success) {
                messages.push(regionsRes.error || 'خطا در دریافت فهرست مناطق ارسال.');
            }
            if (!originsRes.success) {
                messages.push(originsRes.error || 'خطا در دریافت فهرست مبدأهای ارسال.');
            }
            setError(messages.join(' '));
            setLoading(false);
            return false;
        }

        setRegions(Array.isArray(regionsRes.data) ? regionsRes.data : []);
        setOrigins(Array.isArray(originsRes.data) ? originsRes.data : []);
        setLoading(false);
        return true;
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const regionFilterOptions = useMemo(
        () => [
            { value: 'all', label: 'همهٔ مناطق' },
            ...regions.map((region) => ({
                value: region.id,
                label: region.isActive ? region.displayName : `${region.displayName} (غیرفعال)`,
            })),
        ],
        [regions],
    );

    const filteredOrigins = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        return origins.filter((origin) => {
            if (regionFilter !== 'all' && origin.regionId !== regionFilter) return false;
            if (statusFilter === 'active' && !origin.isActive) return false;
            if (statusFilter === 'inactive' && origin.isActive) return false;
            if (!needle) return true;
            return (
                String(origin.displayName || '').toLowerCase().includes(needle)
                || String(origin.originId || '').toLowerCase().includes(needle)
                || String(origin.regionDisplayName || '').toLowerCase().includes(needle)
                || String(origin.regionCode || '').toLowerCase().includes(needle)
            );
        });
    }, [origins, regionFilter, statusFilter, searchQuery]);

    const filteredRegions = useMemo(() => {
        const needle = searchQuery.trim().toLowerCase();
        return regions.filter((region) => {
            if (statusFilter === 'active' && !region.isActive) return false;
            if (statusFilter === 'inactive' && region.isActive) return false;
            if (!needle) return true;
            return (
                String(region.displayName || '').toLowerCase().includes(needle)
                || String(region.code || '').toLowerCase().includes(needle)
            );
        });
    }, [regions, statusFilter, searchQuery]);

    const tabs = useMemo(
        () => [
            { id: 'origins', label: 'مبدأهای ارسال', count: origins.length },
            { id: 'regions', label: 'مناطق ارسال', count: regions.length },
        ],
        [origins.length, regions.length],
    );

    const handleOriginUpdatedFromDrawer = useCallback(async (patch) => {
        if (!patch?.originId) return;
        // پاسخ‌های قدیمی‌تر فهرست را پیش از اعمال نتیجهٔ تازهٔ بای‌مانی بی‌اعتبار می‌کنیم.
        loadSeqRef.current += 1;
        setOrigins((prev) => prev.map((item) => {
            if (item.originId !== patch.originId) return item;
            return {
                ...item,
                ...(patch.hasSenderProfile !== undefined ? { hasSenderProfile: Boolean(patch.hasSenderProfile) } : {}),
                ...(patch.isSampleSenderProfile !== undefined ? { isSampleSenderProfile: Boolean(patch.isSampleSenderProfile) } : {}),
                ...(patch.hasPickupCoordinates !== undefined ? { hasPickupCoordinates: Boolean(patch.hasPickupCoordinates) } : {}),
                ...(patch.hasSettings !== undefined ? { hasSettings: Boolean(patch.hasSettings) } : {}),
                ...(patch.isOperational !== undefined ? { isOperational: Boolean(patch.isOperational) } : {}),
            };
        }));
        await loadData({ silent: true });
    }, [loadData]);

    const activeDrawerOrigin = useMemo(() => {
        if (!drawerOrigin) return null;
        return origins.find((item) => item.originId === drawerOrigin.originId) || drawerOrigin;
    }, [drawerOrigin, origins]);

    const handleOriginSubmit = async ({ originId, displayName, regionId }) => {
        setActionError('');
        const isEdit = originModal.mode === 'edit' && Boolean(originModal.origin);

        const res = isEdit
            ? await updateAdminShippingOrigin({
                originId: originModal.origin.originId,
                displayName,
                regionId,
            })
            : await createAdminShippingOrigin({
                originId,
                displayName,
                regionId,
            });

        if (!res.success) {
            return res;
        }

        setOriginModal({ open: false, mode: 'create', origin: null });
        if (res.data?.catalogSyncSucceeded === false) {
            setActionError('مبدأ در بای‌مانی ذخیره شد، اما همگام‌سازی با فروشگاه انجام نشد. پس از رفع اختلال، دوباره مبدأ را ویرایش و ذخیره کنید.');
        } else {
            toast(isEdit ? 'مبدأ ارسال با موفقیت ویرایش شد.' : 'مبدأ ارسال با وضعیت غیرفعال ایجاد شد.', 'success');
        }
        await loadData({ silent: true });
        return res;
    };

    const handleRegionSubmit = async ({ regionId, code, displayName, isActive }) => {
        setActionError('');
        const isCreate = regionModal.mode === 'create';
        const res = isCreate
            ? await createAdminShippingRegion({
                code,
                displayName,
                isActive,
            })
            : await updateAdminShippingRegion({
                regionId,
                displayName,
                isActive,
            });

        if (!res.success) {
            return res;
        }

        setRegionModal({ open: false, mode: 'edit', region: null });
        toast(isCreate ? 'منطقهٔ ارسال با موفقیت ایجاد شد.' : 'منطقهٔ ارسال با موفقیت ویرایش شد.', 'success');
        await loadData({ silent: true });
        return res;
    };

    const handleConfirmStatusToggle = async () => {
        if (!statusTarget || statusSubmittingRef.current) return;
        statusSubmittingRef.current = true;
        setStatusSubmitting(true);
        setActionError('');

        const { origin, nextIsActive } = statusTarget;
        try {
            const res = await setAdminShippingOriginStatus({
                originId: origin.originId,
                isActive: nextIsActive,
            });

            if (!res.success) {
                const message = res.error || 'تغییر وضعیت مبدأ انجام نشد.';
                setActionError(message);
                toast(message, 'error');
                setStatusTarget(null);
                return;
            }

            setStatusTarget(null);
            if (res.data?.catalogSyncSucceeded === false) {
                setActionError('مبدأ فعال شد، اما همگام‌سازی با فروشگاه انجام نشد. پس از رفع اختلال، دوباره مبدأ را ویرایش و ذخیره کنید.');
            } else {
                toast(
                    nextIsActive
                        ? `مبدأ «${origin.displayName}» فعال شد.`
                        : `مبدأ «${origin.displayName}» غیرفعال شد.`,
                    'success',
                );
            }
            await loadData({ silent: true });
        } finally {
            statusSubmittingRef.current = false;
            setStatusSubmitting(false);
        }
    };

    const clearFilters = () => {
        setRegionFilter('all');
        setStatusFilter('all');
        setSearchQuery('');
    };

    const hasActiveFilters = regionFilter !== 'all' || statusFilter !== 'all' || Boolean(searchQuery.trim());

    return (
        <div className={styles.wrapper}>
            <AdminPageHeader
                icon={Truck}
                title="مدیریت ارسال"
                subtitle="مشاهده و مدیریت مناطق و مبدأهای ارسال متصل به سامانهٔ مالی"
                count={
                    !loading && !error
                        ? activeTab === 'origins'
                            ? `${numberFormatter.format(filteredOrigins.length)} مبدأ`
                            : `${numberFormatter.format(filteredRegions.length)} منطقه`
                        : undefined
                }
                actions={(
                    <div className={styles.headerActions}>
                        <AdminButton
                            variant="secondary"
                            size="sm"
                            icon={RefreshCw}
                            onClick={() => loadData()}
                            disabled={loading}
                        >
                            بازخوانی
                        </AdminButton>
                        <Can permission={ADMIN_PERMISSIONS.COURSES_MANAGE}>
                            {activeTab === 'regions' ? (
                                <AdminButton
                                    variant="primary"
                                    size="sm"
                                    icon={Plus}
                                    onClick={() => setRegionModal({ open: true, mode: 'create', region: null })}
                                    disabled={loading}
                                >
                                    ایجاد منطقه
                                </AdminButton>
                            ) : (
                                <AdminButton
                                    variant="primary"
                                    size="sm"
                                    icon={Plus}
                                    onClick={() => setOriginModal({ open: true, mode: 'create', origin: null })}
                                    disabled={loading || regions.length === 0}
                                >
                                    ایجاد مبدأ
                                </AdminButton>
                            )}
                        </Can>
                    </div>
                )}
            />

            <AdminToolbar className={styles.toolbar}>
                <AdminTabs
                    tabs={tabs}
                    activeTab={activeTab}
                    onChange={setActiveTab}
                    ariaLabel="بخش‌های مدیریت ارسال"
                />

                <div className={styles.toolbarControls}>
                    {activeTab === 'origins' && (
                        <div className={styles.filterSelect}>
                            <AdminSelect
                                value={regionFilter}
                                onChange={setRegionFilter}
                                options={regionFilterOptions}
                                placeholder="همهٔ مناطق"
                                ariaLabel="فیلتر بر اساس منطقه"
                                disabled={loading}
                            />
                        </div>
                    )}
                    <div className={styles.filterSelect}>
                        <AdminSelect
                            value={statusFilter}
                            onChange={setStatusFilter}
                            options={STATUS_FILTER_OPTIONS}
                            placeholder="همهٔ وضعیت‌ها"
                            ariaLabel="فیلتر بر اساس وضعیت"
                            disabled={loading}
                        />
                    </div>
                    <div className={styles.searchWrap}>
                        <AdminSearch
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            onClear={() => setSearchQuery('')}
                            placeholder={
                                activeTab === 'origins'
                                    ? 'جستجو در نام، شناسه یا منطقه...'
                                    : 'جستجو در نام یا کد منطقه...'
                            }
                        />
                    </div>
                </div>
            </AdminToolbar>

            {actionError && (
                <div className={styles.statusRowError} role="alert">
                    <p className={styles.statusRowErrorText}>{actionError}</p>
                    <AdminButton
                        variant="icon"
                        size="sm"
                        aria-label="بستن پیام خطا"
                        onClick={() => setActionError('')}
                    >
                        <X size={16} aria-hidden="true" />
                    </AdminButton>
                </div>
            )}

            {loading ? (
                <AdminSkeleton variant="rows" count={5} />
            ) : error ? (
                <AdminErrorState message={error} onRetry={() => loadData()} />
            ) : activeTab === 'origins' ? (
                <>
                    {filteredOrigins.length === 0 ? (
                        <AdminEmptyState
                            icon={MapPin}
                            title={hasActiveFilters ? 'مبدأی مطابق فیلترها یافت نشد' : 'هنوز مبدأ ارسالی ثبت نشده است'}
                            description={
                                hasActiveFilters
                                    ? 'فیلتر منطقه، وضعیت یا عبارت جستجو را تغییر دهید.'
                                    : 'برای شروع، یک مبدأ ارسال جدید با وضعیت غیرفعال ایجاد کنید.'
                            }
                            action={
                                hasActiveFilters ? (
                                    <AdminButton variant="secondary" size="sm" onClick={clearFilters}>
                                        پاک‌کردن فیلترها
                                    </AdminButton>
                                ) : null
                            }
                        />
                    ) : (
                        <AdminTableContainer>
                            <AdminTable headers={ORIGIN_HEADERS} className={styles.originsTable}>
                                {filteredOrigins.map((origin) => (
                                    <tr key={origin.originId}>
                                        <td className={styles.mobileFullCell}>
                                            <div className={styles.cellStack}>
                                                <span className={styles.primaryText}>{origin.displayName}</span>
                                                <span className={styles.codeText}>{origin.originId}</span>
                                            </div>
                                        </td>
                                        <td data-label="منطقه">
                                            <div className={styles.cellStack}>
                                                <span className={styles.primaryText}>{origin.regionDisplayName}</span>
                                                <div className={styles.badgesGroup}>
                                                    <span className={styles.codeText}>{origin.regionCode}</span>
                                                    {!origin.regionIsActive && (
                                                        <AdminBadge text="منطقه غیرفعال" variant="warning" />
                                                    )}
                                                </div>
                                            </div>
                                        </td>
                                        <td data-label="وضعیت">
                                            <AdminBadge
                                                text={origin.isActive ? 'فعال' : 'غیرفعال'}
                                                variant={origin.isActive ? 'success' : 'default'}
                                            />
                                        </td>
                                        <td data-label="عملیاتی">
                                            {origin.isOperational ? (
                                                <span className={styles.statusText}>عملیاتی</span>
                                            ) : (
                                                <AdminBadge text="غیرعملیاتی" variant="warning" />
                                            )}
                                        </td>
                                        <td data-label="مشخصات فرستنده" className={styles.mobileFullRow}>
                                            {renderSenderProfileCell(origin)}
                                        </td>
                                        <td data-label="تنظیمات">
                                            {origin.hasSettings ? (
                                                <span className={styles.statusText}>دارای تنظیمات</span>
                                            ) : (
                                                <AdminBadge text="بدون تنظیمات" variant="warning" />
                                            )}
                                        </td>
                                        <td className={styles.mobileActionsCell}>
                                            <Can permission={ADMIN_PERMISSIONS.COURSES_MANAGE}>
                                                <div className={styles.actionsRow}>
                                                    <AdminButton
                                                        variant="secondary"
                                                        size="sm"
                                                        icon={SlidersHorizontal}
                                                        onClick={() => setDrawerOrigin(origin)}
                                                    >
                                                        فرستنده و تنظیمات
                                                    </AdminButton>
                                                    <AdminButton
                                                        variant="secondary"
                                                        size="sm"
                                                        icon={Pencil}
                                                        onClick={() => setOriginModal({ open: true, mode: 'edit', origin })}
                                                    >
                                                        ویرایش
                                                    </AdminButton>
                                                    <AdminButton
                                                        variant="ghost"
                                                        size="sm"
                                                        icon={Power}
                                                        onClick={() => setStatusTarget({
                                                            origin,
                                                            nextIsActive: !origin.isActive,
                                                        })}
                                                    >
                                                        {origin.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                                                    </AdminButton>
                                                </div>
                                            </Can>
                                        </td>
                                    </tr>
                                ))}
                            </AdminTable>
                        </AdminTableContainer>
                    )}
                </>
            ) : (
                filteredRegions.length === 0 ? (
                    <AdminEmptyState
                        icon={Globe2}
                        title={hasActiveFilters ? 'منطقه‌ای مطابق فیلترها یافت نشد' : 'منطقه‌ای یافت نشد'}
                        description={
                            hasActiveFilters
                                ? 'فیلتر وضعیت یا عبارت جستجو را تغییر دهید.'
                                : 'هیچ منطقهٔ ارسالی از سامانهٔ مالی دریافت نشد.'
                        }
                        action={
                            hasActiveFilters ? (
                                <AdminButton variant="secondary" size="sm" onClick={clearFilters}>
                                    پاک‌کردن فیلترها
                                </AdminButton>
                            ) : null
                        }
                    />
                ) : (
                    <AdminTableContainer>
                        <AdminTable headers={REGION_HEADERS} className={styles.regionsTable}>
                            {filteredRegions.map((region) => (
                                <tr key={region.id}>
                                    <td className={styles.mobileFullCell}>
                                        <span className={styles.primaryText}>{region.displayName}</span>
                                    </td>
                                    <td data-label="کد منطقه">
                                        <span className={styles.codeText}>{region.code}</span>
                                    </td>
                                    <td data-label="وضعیت">
                                        <AdminBadge
                                            text={region.isActive ? 'فعال' : 'غیرفعال'}
                                            variant={region.isActive ? 'success' : 'default'}
                                        />
                                    </td>
                                    <td data-label="تعداد مبدأها" className={styles.numericCell}>
                                        {numberFormatter.format(region.originCount)}
                                    </td>
                                    <td data-label="مبدأهای فعال" className={styles.numericCell}>
                                        {numberFormatter.format(region.activeOriginCount)}
                                    </td>
                                    <td className={styles.mobileActionsCell}>
                                        <Can permission={ADMIN_PERMISSIONS.COURSES_MANAGE}>
                                            <div className={styles.actionsRow}>
                                                <AdminButton
                                                    variant="secondary"
                                                    size="sm"
                                                    icon={Users}
                                                    onClick={() => setOperatorsRegion(region)}
                                                >
                                                    مسئولان
                                                </AdminButton>
                                                <AdminButton
                                                    variant="secondary"
                                                    size="sm"
                                                    icon={Pencil}
                                                    onClick={() => setRegionModal({ open: true, mode: 'edit', region })}
                                                >
                                                    ویرایش
                                                </AdminButton>
                                            </div>
                                        </Can>
                                    </td>
                                </tr>
                            ))}
                        </AdminTable>
                    </AdminTableContainer>
                )
            )}

            <ShippingOriginDrawer
                isOpen={Boolean(activeDrawerOrigin)}
                origin={activeDrawerOrigin}
                onClose={() => setDrawerOrigin(null)}
                onOriginUpdated={handleOriginUpdatedFromDrawer}
                onToast={toast}
                canManage={canManage}
            />

            <ShippingOriginModal
                isOpen={originModal.open}
                mode={originModal.mode}
                origin={originModal.origin}
                regions={regions}
                onClose={() => setOriginModal({ open: false, mode: 'create', origin: null })}
                onSubmit={handleOriginSubmit}
            />

            <ShippingRegionModal
                isOpen={regionModal.open}
                mode={regionModal.mode}
                region={regionModal.region}
                onClose={() => setRegionModal({ open: false, mode: 'edit', region: null })}
                onSubmit={handleRegionSubmit}
            />

            <ShippingRegionOperatorsModal
                isOpen={Boolean(operatorsRegion)}
                region={operatorsRegion}
                onClose={() => setOperatorsRegion(null)}
                onToast={toast}
            />

            <AdminConfirmDialog
                isOpen={Boolean(statusTarget)}
                onClose={() => {
                    if (!statusSubmitting) setStatusTarget(null);
                }}
                onConfirm={handleConfirmStatusToggle}
                title={statusTarget?.nextIsActive ? 'تأیید فعال‌سازی مبدأ' : 'تأیید غیرفعال‌سازی مبدأ'}
                message={
                    statusTarget?.nextIsActive
                        ? `آیا از فعال‌سازی مبدأ «${statusTarget?.origin?.displayName || ''}» مطمئن هستید؟ اعتبارسنجی نهایی توسط سامانهٔ مالی انجام می‌شود.`
                        : `آیا از غیرفعال‌سازی مبدأ «${statusTarget?.origin?.displayName || ''}» مطمئن هستید؟`
                }
                confirmLabel={statusTarget?.nextIsActive ? 'فعال‌سازی' : 'غیرفعال‌سازی'}
                variant={statusTarget?.nextIsActive ? 'success' : 'danger'}
                loading={statusSubmitting}
            />

            <AdminToastViewport toasts={toasts} onDismiss={dismiss} />
        </div>
    );
}
