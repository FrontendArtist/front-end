'use client';

/**
 * @file ShippingRegionOperatorsModal.jsx
 * @description مدیریت انتساب مسئولان ارسال به یک منطقه (REGION-04).
 * مسئول منتسب‌شده (در صورت نداشتن نقش Admin کل) فقط به سفارش‌ها و عملیات ارسال همان منطقه دسترسی دارد.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2, UserPlus, Users } from 'lucide-react';
import {
    assignAdminShippingRegionOperator,
    listAdminShippingRegionOperatorCandidates,
    listAdminShippingRegionOperators,
    removeAdminShippingRegionOperator,
} from '@/lib/admin/adminByeMoneyClient';
import AdminBadge from '@/components/admin/Shared/AdminBadge';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminField, AdminInput } from '@/components/admin/Shared/AdminField';
import AdminModal from '@/components/admin/Shared/AdminModal';
import { AdminEmptyState, AdminErrorState, AdminSkeleton } from '@/components/admin/Shared/AdminStates';
import styles from './Shipping.module.scss';

export default function ShippingRegionOperatorsModal({
    isOpen,
    region = null,
    onClose,
    onToast,
}) {
    const searchInputId = useId();
    const loadSeqRef = useRef(0);

    const [operators, setOperators] = useState([]);
    const [candidates, setCandidates] = useState([]);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [actionError, setActionError] = useState('');
    const [busyUserId, setBusyUserId] = useState('');

    const loadAll = useCallback(async (regionId, searchQuery = '') => {
        if (!regionId) return;
        const seq = ++loadSeqRef.current;
        setLoading(true);
        setError('');
        try {
            const [opsRes, candRes] = await Promise.all([
                listAdminShippingRegionOperators(regionId),
                listAdminShippingRegionOperatorCandidates(searchQuery),
            ]);
            if (seq !== loadSeqRef.current) return;

            if (!opsRes?.success) {
                setError(opsRes?.error || 'خطا در دریافت فهرست مسئولان منطقه.');
                return;
            }
            if (!candRes?.success) {
                setError(candRes?.error || 'خطا در دریافت فهرست کاربران.');
                return;
            }

            setOperators(Array.isArray(opsRes.data) ? opsRes.data : []);
            setCandidates(Array.isArray(candRes.data) ? candRes.data : []);
        } catch {
            if (seq === loadSeqRef.current) {
                setError('خطا در برقراری ارتباط با سامانه.');
            }
        } finally {
            if (seq === loadSeqRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        if (!isOpen || !region?.id) return;
        setSearch('');
        setActionError('');
        setBusyUserId('');
        loadAll(region.id, '');
    }, [isOpen, region?.id, loadAll]);

    const assignedIds = useMemo(
        () => new Set(operators.map((op) => op.userId)),
        [operators],
    );

    const availableCandidates = useMemo(() => {
        const term = search.trim().toLowerCase();
        return candidates.filter((cand) => {
            if (assignedIds.has(cand.userId)) return false;
            if (!term) return true;
            return (
                (cand.displayName || '').toLowerCase().includes(term)
                || (cand.phone || '').includes(term)
                || (cand.externalUserId || '').toLowerCase().includes(term)
            );
        });
    }, [candidates, assignedIds, search]);

    const handleSearch = async (e) => {
        e.preventDefault();
        if (!region?.id) return;
        setActionError('');
        await loadAll(region.id, search.trim());
    };

    const handleAssign = async (candidate) => {
        if (!region?.id || busyUserId) return;
        setBusyUserId(candidate.userId);
        setActionError('');
        try {
            const res = await assignAdminShippingRegionOperator({
                regionId: region.id,
                userId: candidate.userId,
            });
            if (!res?.success) {
                setActionError(res?.error || 'افزودن مسئول ناموفق بود.');
                return;
            }
            setOperators((prev) => [res.data, ...prev]);
            onToast?.success?.('مسئول به منطقه منتسب شد.');
        } catch {
            setActionError('خطا در ثبت انتساب مسئول.');
        } finally {
            setBusyUserId('');
        }
    };

    const handleRemove = async (operator) => {
        if (!region?.id || busyUserId) return;
        setBusyUserId(operator.userId);
        setActionError('');
        try {
            const res = await removeAdminShippingRegionOperator({
                regionId: region.id,
                userId: operator.userId,
            });
            if (!res?.success) {
                setActionError(res?.error || 'حذف انتساب ناموفق بود.');
                return;
            }
            setOperators((prev) => prev.filter((item) => item.userId !== operator.userId));
            onToast?.success?.('انتساب مسئول حذف شد.');
        } catch {
            setActionError('خطا در حذف انتساب مسئول.');
        } finally {
            setBusyUserId('');
        }
    };

    return (
        <AdminModal
            isOpen={isOpen}
            onClose={onClose}
            title={region ? `مسئولان منطقه «${region.displayName}»` : 'مسئولان منطقه'}
            subtitle="مسئولان منتسب‌شده (به جز مدیر کل) فقط سفارش‌ها و عملیات ارسال مناطق خود را می‌بینند و به سفارش‌های قدیمی بدون منطقه یا تنظیمات دسترسی ندارند."
            icon={Users}
            size="lg"
            footer={(
                <AdminButton variant="secondary" onClick={onClose}>
                    بستن
                </AdminButton>
            )}
        >
            <div className={styles.modalBody}>
                {actionError && (
                    <div className={styles.inlineError} role="alert">
                        {actionError}
                    </div>
                )}

                {loading ? (
                    <AdminSkeleton rows={4} />
                ) : error ? (
                    <AdminErrorState message={error} onRetry={() => loadAll(region?.id, search.trim())} />
                ) : (
                    <>
                        <div className={styles.sectionBlock}>
                            <h4 className={styles.sectionTitle}>مسئولان فعلی ({operators.length})</h4>
                            {operators.length === 0 ? (
                                <AdminEmptyState
                                    icon={Users}
                                    title="مسئولی برای این منطقه ثبت نشده است"
                                    description="در حال حاضر سفارش‌های این منطقه فقط توسط مدیر کل قابل رسیدگی است."
                                />
                            ) : (
                                <div className={styles.operatorList}>
                                    {operators.map((op) => (
                                        <div key={op.userId} className={styles.operatorRow}>
                                            <div className={styles.cellStack}>
                                                <span className={styles.primaryText}>
                                                    {op.displayName || `کاربر ${op.externalUserId}`}
                                                </span>
                                                <span className={styles.metaText}>
                                                    {op.phone || op.externalUserId}
                                                </span>
                                            </div>
                                            <AdminButton
                                                variant="ghost"
                                                size="sm"
                                                icon={Trash2}
                                                disabled={busyUserId === op.userId}
                                                onClick={() => handleRemove(op)}
                                            >
                                                حذف
                                            </AdminButton>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className={styles.sectionBlock}>
                            <h4 className={styles.sectionTitle}>افزودن مسئول جدید</h4>
                            <form onSubmit={handleSearch} className={styles.operatorSearchRow}>
                                <AdminField label="جستجوی کاربر (نام، موبایل یا شناسه)" htmlFor={searchInputId}>
                                    <AdminInput
                                        id={searchInputId}
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="نام، شماره موبایل یا شناسه..."
                                    />
                                </AdminField>
                                <AdminButton type="submit" variant="secondary" size="sm">
                                    جستجو
                                </AdminButton>
                            </form>

                            {availableCandidates.length === 0 ? (
                                <p className={styles.metaText}>کاربر قابل انتسابی یافت نشد.</p>
                            ) : (
                                <div className={styles.operatorList}>
                                    {availableCandidates.slice(0, 10).map((cand) => (
                                        <div key={cand.userId} className={styles.operatorRow}>
                                            <div className={styles.cellStack}>
                                                <span className={styles.primaryText}>
                                                    {cand.displayName || `کاربر ${cand.externalUserId}`}
                                                </span>
                                                <div className={styles.metaRow}>
                                                    <span className={styles.metaText}>
                                                        {cand.phone || cand.externalUserId}
                                                    </span>
                                                    {cand.roles.includes('Admin') && (
                                                        <AdminBadge text="مدیر کل" variant="default" />
                                                    )}
                                                </div>
                                            </div>
                                            <AdminButton
                                                variant="secondary"
                                                size="sm"
                                                icon={UserPlus}
                                                disabled={busyUserId === cand.userId}
                                                onClick={() => handleAssign(cand)}
                                            >
                                                انتساب
                                            </AdminButton>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </AdminModal>
    );
}
