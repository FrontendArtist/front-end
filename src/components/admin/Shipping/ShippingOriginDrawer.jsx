'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Settings2, UserCheck } from 'lucide-react';
import AdminConfirmDialog from '@/components/admin/Shared/AdminConfirmDialog';
import AdminDrawer from '@/components/admin/Shared/AdminDrawer';
import {
    getAdminShippingOrigin,
    getAdminShippingOriginSettings,
} from '@/lib/admin/adminByeMoneyClient';
import OriginSettingsForm from './OriginSettingsForm';
import SenderProfileForm from './SenderProfileForm';
import styles from './Shipping.module.scss';

export default function ShippingOriginDrawer({
    isOpen,
    origin = null,
    onClose,
    onOriginUpdated,
    onToast,
    canManage = false,
}) {
    const [activeTab, setActiveTab] = useState('sender');
    const [originDetail, setOriginDetail] = useState(null);
    const [originLoading, setOriginLoading] = useState(false);
    const [originError, setOriginError] = useState('');
    const [originLoadVersion, setOriginLoadVersion] = useState(0);

    const [settingData, setSettingData] = useState(null);
    const [settingExists, setSettingExists] = useState(false);
    const [settingResolved, setSettingResolved] = useState(false);
    const [settingLoading, setSettingLoading] = useState(false);
    const [settingError, setSettingError] = useState('');
    const [settingLoadVersion, setSettingLoadVersion] = useState(0);

    const [senderDirty, setSenderDirty] = useState(false);
    const [settingsDirty, setSettingsDirty] = useState(false);
    const [senderSubmitting, setSenderSubmitting] = useState(false);
    const [settingsSubmitting, setSettingsSubmitting] = useState(false);
    const [discardConfirm, setDiscardConfirm] = useState(null); // 'close' | 'refresh'

    const originId = origin?.originId || '';
    const activeOriginRef = useRef('');
    const senderSubmittingRef = useRef(false);
    const settingsSubmittingRef = useRef(false);
    const originReqRef = useRef(0);
    const settingsReqRef = useRef(0);
    const originAbortRef = useRef(null);
    const settingsAbortRef = useRef(null);

    const isBusy = senderSubmitting || settingsSubmitting;
    const isBusyRef = () => senderSubmittingRef.current || settingsSubmittingRef.current;

    const handleSenderSubmittingChange = useCallback((busy) => {
        senderSubmittingRef.current = Boolean(busy);
        setSenderSubmitting(Boolean(busy));
    }, []);

    const handleSettingsSubmittingChange = useCallback((busy) => {
        settingsSubmittingRef.current = Boolean(busy);
        setSettingsSubmitting(Boolean(busy));
    }, []);

    const abortInFlight = useCallback(() => {
        if (originAbortRef.current) {
            originAbortRef.current.abort();
            originAbortRef.current = null;
        }
        if (settingsAbortRef.current) {
            settingsAbortRef.current.abort();
            settingsAbortRef.current = null;
        }
    }, []);

    const fetchOriginDetail = useCallback(async (targetOriginId) => {
        if (!targetOriginId) return;
        if (originAbortRef.current) originAbortRef.current.abort();
        const controller = new AbortController();
        originAbortRef.current = controller;
        const reqId = ++originReqRef.current;

        setOriginLoading(true);
        setOriginError('');
        try {
            const res = await getAdminShippingOrigin({
                originId: targetOriginId,
                signal: controller.signal,
            });
            if (reqId !== originReqRef.current || activeOriginRef.current !== targetOriginId) {
                return;
            }
            if (!res.success) {
                setOriginDetail(null);
                setOriginError(res.error || 'دریافت اطلاعات فرستنده ناموفق بود.');
                return;
            }
            setOriginDetail(res.data);
            setOriginLoadVersion((v) => v + 1);
            setSenderDirty(false);
        } catch (err) {
            if (err?.name === 'AbortError') return;
            if (reqId === originReqRef.current && activeOriginRef.current === targetOriginId) {
                setOriginError('خطا در دریافت اطلاعات فرستنده.');
            }
        } finally {
            if (reqId === originReqRef.current && activeOriginRef.current === targetOriginId) {
                setOriginLoading(false);
            }
        }
    }, []);

    const fetchSettings = useCallback(async (targetOriginId) => {
        if (!targetOriginId) return;
        if (settingsAbortRef.current) settingsAbortRef.current.abort();
        const controller = new AbortController();
        settingsAbortRef.current = controller;
        const reqId = ++settingsReqRef.current;

        setSettingLoading(true);
        setSettingError('');
        try {
            const res = await getAdminShippingOriginSettings({
                originId: targetOriginId,
                signal: controller.signal,
            });
            if (reqId !== settingsReqRef.current || activeOriginRef.current !== targetOriginId) {
                return;
            }
            if (!res.success) {
                if (res.status === 404 && (res.code === 'ORIGIN_SETTING_NOT_FOUND' || res.errorCode === 'ORIGIN_SETTING_NOT_FOUND')) {
                    // نبود تنظیمات خطای مسدودکننده نیست؛ کاربر می‌تواند تنظیمات جدید ثبت کند.
                    setSettingData(null);
                    setSettingExists(false);
                    setSettingResolved(true);
                    setSettingError('');
                    setSettingLoadVersion((v) => v + 1);
                    setSettingsDirty(false);
                    return;
                }
                setSettingData(null);
                setSettingExists(false);
                setSettingResolved(false);
                setSettingError(res.error || 'دریافت تنظیمات ارسال ناموفق بود.');
                return;
            }

            setSettingData(res.data);
            setSettingExists(true);
            setSettingResolved(true);
            setSettingLoadVersion((v) => v + 1);
            setSettingsDirty(false);
        } catch (err) {
            if (err?.name === 'AbortError') return;
            if (reqId === settingsReqRef.current && activeOriginRef.current === targetOriginId) {
                setSettingError('خطا در دریافت تنظیمات ارسال.');
            }
        } finally {
            if (reqId === settingsReqRef.current && activeOriginRef.current === targetOriginId) {
                setSettingLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        if (!isOpen || !originId) {
            activeOriginRef.current = '';
            abortInFlight();
            setOriginDetail(null);
            setOriginError('');
            setSettingData(null);
            setSettingExists(false);
            setSettingResolved(false);
            setSettingError('');
            setSenderDirty(false);
            setSettingsDirty(false);
            senderSubmittingRef.current = false;
            settingsSubmittingRef.current = false;
            setSenderSubmitting(false);
            setSettingsSubmitting(false);
            setDiscardConfirm(null);
            return undefined;
        }

        // پاک‌سازی کامل دادهٔ مبدأ قبلی پیش از شروع دریافت مبدأ جدید
        activeOriginRef.current = originId;
        setActiveTab('sender');
        setOriginDetail(null);
        setOriginError('');
        setSettingData(null);
        setSettingExists(false);
        setSettingResolved(false);
        setSettingError('');
        setSenderDirty(false);
        setSettingsDirty(false);
        senderSubmittingRef.current = false;
        settingsSubmittingRef.current = false;
        setSenderSubmitting(false);
        setSettingsSubmitting(false);
        setDiscardConfirm(null);

        fetchOriginDetail(originId);
        fetchSettings(originId);

        return () => {
            abortInFlight();
        };
    }, [isOpen, originId, fetchOriginDetail, fetchSettings, abortInFlight]);

    const hasAnyDirty = senderDirty || settingsDirty;

    const performReload = useCallback(() => {
        if (!originId || isBusyRef()) return;
        fetchOriginDetail(originId);
        fetchSettings(originId);
    }, [originId, fetchOriginDetail, fetchSettings]);

    const handleRequestClose = () => {
        if (isBusyRef()) return;
        if (hasAnyDirty) {
            setDiscardConfirm('close');
            return;
        }
        onClose?.();
    };

    const handleRequestRefresh = () => {
        if (isBusyRef()) return;
        if (hasAnyDirty) {
            setDiscardConfirm('refresh');
            return;
        }
        performReload();
    };

    const handleConfirmDiscard = () => {
        if (isBusyRef()) return;
        const action = discardConfirm;
        setDiscardConfirm(null);
        if (action === 'close') {
            setSenderDirty(false);
            setSettingsDirty(false);
            onClose?.();
        } else if (action === 'refresh') {
            performReload();
        }
    };

    const handleSenderSaved = (savedDetail, savedOriginId) => {
        const targetOriginId = savedOriginId || savedDetail?.originId;
        if (!targetOriginId || activeOriginRef.current !== targetOriginId) return;
        // پاسخ‌های GET قدیمی‌تر را بی‌اعتبار می‌کنیم تا نتیجهٔ ذخیرهٔ تازه بازنویسی نشود.
        originReqRef.current += 1;
        if (originAbortRef.current) {
            originAbortRef.current.abort();
            originAbortRef.current = null;
        }
        setOriginDetail(savedDetail);
        setSenderDirty(false);
        // فرم تنظیمات دست‌نخورده می‌ماند!
        onOriginUpdated?.(savedDetail);
    };

    const handleSettingsSaved = (savedSetting, savedOriginId) => {
        const targetOriginId = savedOriginId || savedSetting?.originId;
        if (!targetOriginId || activeOriginRef.current !== targetOriginId) return;
        // پاسخ‌های GET قدیمی‌تر را بی‌اعتبار می‌کنیم تا نتیجهٔ ذخیرهٔ تازه بازنویسی نشود.
        settingsReqRef.current += 1;
        if (settingsAbortRef.current) {
            settingsAbortRef.current.abort();
            settingsAbortRef.current = null;
        }
        setSettingData(savedSetting);
        setSettingExists(true);
        setSettingResolved(true);
        setSettingsDirty(false);
        // فرم اطلاعات فرستنده دست‌نخورده می‌ماند!
        onOriginUpdated?.({
            originId: targetOriginId,
            hasSettings: true,
        });
    };

    const displayOrigin = originDetail || origin;
    const isActive = Boolean(displayOrigin?.isActive);
    const isOperational = Boolean(displayOrigin?.isOperational);
    const hasSettings = settingResolved ? settingExists : Boolean(displayOrigin?.hasSettings);
    const isSample = Boolean(displayOrigin?.isSampleSenderProfile);

    const badges = useMemo(() => {
        if (!displayOrigin) return [];
        return [
            {
                key: 'active',
                label: isActive ? 'فعال' : 'غیرفعال',
                variant: isActive ? 'success' : 'default',
            },
            {
                key: 'operational',
                label: isOperational ? 'عملیاتی' : 'غیرعملیاتی',
                variant: isOperational ? 'default' : 'warning',
            },
            {
                key: 'settings',
                label: hasSettings ? 'دارای تنظیمات' : 'بدون تنظیمات',
                variant: hasSettings ? 'default' : 'warning',
            },
            isSample
                ? {
                    key: 'sample',
                    label: 'پروفایل نمونه',
                    variant: 'warning',
                }
                : null,
        ].filter(Boolean);
    }, [displayOrigin, isActive, isOperational, hasSettings, isSample]);

    const tabs = useMemo(
        () => [
            {
                key: 'sender',
                label: senderDirty ? 'اطلاعات فرستنده *' : 'اطلاعات فرستنده',
                icon: UserCheck,
            },
            {
                key: 'settings',
                label: settingsDirty ? 'تنظیمات ارسال *' : 'تنظیمات ارسال',
                icon: Settings2,
            },
        ],
        [senderDirty, settingsDirty],
    );

    return (
        <>
            <AdminDrawer
                isOpen={isOpen}
                onClose={handleRequestClose}
                eyebrow={originId ? `شناسه: ${originId}` : undefined}
                title={displayOrigin?.displayName || 'مدیریت مبدأ ارسال'}
                badges={badges}
                tabs={tabs}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                tabsAriaLabel="فرستنده و تنظیمات ارسال مبدأ"
                onRefresh={handleRequestRefresh}
                refreshing={originLoading || settingLoading || isBusy}
                closeLabel="بستن جزئیات مبدأ"
            >
                <div className={activeTab === 'sender' ? styles.tabPanel : styles.tabPanelHidden}>
                    <SenderProfileForm
                        key={`sender-${originId}`}
                        originId={originId}
                        isOriginActive={isActive}
                        initialProfile={originDetail?.senderProfile ?? null}
                        isSampleFromServer={isSample}
                        loadVersion={originLoadVersion}
                        loading={originLoading}
                        error={originError}
                        onRetry={() => fetchOriginDetail(originId)}
                        onSaved={handleSenderSaved}
                        onDirtyChange={setSenderDirty}
                        onSubmittingChange={handleSenderSubmittingChange}
                        drawerBusy={isBusy}
                        onRequestReload={handleRequestRefresh}
                        onToast={onToast}
                        canManage={canManage}
                        isActiveOriginRef={activeOriginRef}
                    />
                </div>

                <div className={activeTab === 'settings' ? styles.tabPanel : styles.tabPanelHidden}>
                    <OriginSettingsForm
                        key={`settings-${originId}`}
                        originId={originId}
                        initialSetting={settingData}
                        settingExists={settingExists}
                        loadVersion={settingLoadVersion}
                        loading={settingLoading}
                        error={settingError}
                        onRetry={() => fetchSettings(originId)}
                        onSaved={handleSettingsSaved}
                        onDirtyChange={setSettingsDirty}
                        onSubmittingChange={handleSettingsSubmittingChange}
                        drawerBusy={isBusy}
                        onRequestReload={handleRequestRefresh}
                        onToast={onToast}
                        canManage={canManage}
                        isActiveOriginRef={activeOriginRef}
                    />
                </div>
            </AdminDrawer>

            <AdminConfirmDialog
                isOpen={Boolean(discardConfirm)}
                onClose={() => setDiscardConfirm(null)}
                onConfirm={handleConfirmDiscard}
                title={discardConfirm === 'refresh' ? 'بازخوانی با تغییرات ذخیره‌نشده' : 'بستن با تغییرات ذخیره‌نشده'}
                message={
                    discardConfirm === 'refresh'
                        ? 'تغییرات ذخیره‌نشده‌ای در فرم وجود دارد. در صورت بازخوانی، این تغییرات از بین می‌روند.'
                        : 'تغییرات ذخیره‌نشده‌ای در فرم وجود دارد. آیا مطمئن هستید که بدون ذخیره می‌خواهید پنجره را ببندید؟'
                }
                confirmLabel={discardConfirm === 'refresh' ? 'بازخوانی و نادیده‌گرفتن' : 'بستن بدون ذخیره'}
                variant="danger"
            />
        </>
    );
}
