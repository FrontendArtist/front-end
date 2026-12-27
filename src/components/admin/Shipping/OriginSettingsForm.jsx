'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminDrawerAlert, AdminDrawerCard, AdminDrawerError, AdminDrawerSkeleton } from '@/components/admin/Shared/AdminDrawer';
import { AdminField, AdminInput } from '@/components/admin/Shared/AdminField';
import AdminSelect from '@/components/admin/Shared/AdminSelect';
import { upsertAdminShippingOriginSettings } from '@/lib/admin/adminByeMoneyClient';
import {
    COLLECTION_TYPE_OPTIONS,
    COST_MODE_OPTIONS,
    CUSTOM_CODE_VALUE,
    DISPATCH_CODE_MAX_LENGTH,
    PACKAGING_MODE_OPTIONS,
    getCourierOptions,
    getServiceOptionsForCourier,
    isCourierServiceCompatible,
    isKnownCourier,
    normalizeDispatchCode,
    validateAndBuildOriginSettingPayload,
} from '@/lib/shippingOriginSettings';
import styles from './Shipping.module.scss';

const AMOUNT_LABELS = {
    fixedAmountInNoor: 'مبلغ ثابت ارسال',
    freeShippingThresholdInNoor: 'آستانهٔ ارسال رایگان',
    packagingAmountInNoor: 'مبلغ بسته‌بندی',
};

function amountToInput(value) {
    if (value === null || value === undefined) return '';
    return String(value);
}

function toFormValues(setting) {
    if (!setting || typeof setting !== 'object') {
        // هیچ مقدار پیش‌فرض تجاری پنهانی اعمال نمی‌شود.
        return {
            costMode: '',
            fixedAmountInNoor: '',
            freeShippingThresholdInNoor: '',
            packagingMode: '',
            packagingAmountInNoor: '',
            collectionType: '',
            courierCode: '',
            serviceType: '',
            useCustomCourier: false,
        };
    }

    const unsafeFields = Array.isArray(setting.unsafeAmountFields) ? setting.unsafeAmountFields : [];
    const courierCode = normalizeDispatchCode(setting.courierCode);
    const useCustomCourier = Boolean(courierCode) && !isKnownCourier(courierCode);

    return {
        costMode: setting.costMode || '',
        fixedAmountInNoor: unsafeFields.includes('fixedAmountInNoor')
            ? ''
            : amountToInput(setting.fixedAmountInNoor),
        freeShippingThresholdInNoor: unsafeFields.includes('freeShippingThresholdInNoor')
            ? ''
            : amountToInput(setting.freeShippingThresholdInNoor),
        packagingMode: setting.packagingMode || '',
        packagingAmountInNoor: unsafeFields.includes('packagingAmountInNoor')
            ? ''
            : amountToInput(setting.packagingAmountInNoor),
        collectionType: setting.collectionType || '',
        courierCode,
        serviceType: normalizeDispatchCode(setting.serviceType),
        useCustomCourier,
    };
}

function serializeForm(values) {
    return JSON.stringify(values);
}

export default function OriginSettingsForm({
    originId,
    initialSetting = null,
    settingExists = false,
    loadVersion = 0,
    loading = false,
    error = '',
    onRetry,
    onSaved,
    onDirtyChange,
    onSubmittingChange,
    drawerBusy = false,
    onRequestReload,
    onToast,
    canManage = false,
    isActiveOriginRef,
}) {
    const formId = useId();
    const fixedAmountId = useId();
    const freeThresholdId = useId();
    const packagingAmountId = useId();
    const customCourierId = useId();
    const customServiceId = useId();

    const submittingRef = useRef(false);
    const mountedRef = useRef(true);
    const saveSeqRef = useRef(0);
    const initialSettingRef = useRef(initialSetting);
    initialSettingRef.current = initialSetting;
    const settingExistsRef = useRef(settingExists);
    settingExistsRef.current = settingExists;
    const onSubmittingChangeRef = useRef(onSubmittingChange);
    onSubmittingChangeRef.current = onSubmittingChange;

    const [form, setForm] = useState(() => toFormValues(initialSetting));
    const [baseline, setBaseline] = useState(() => serializeForm(toFormValues(initialSetting)));
    const [exists, setExists] = useState(Boolean(settingExists));
    const [unsafeFields, setUnsafeFields] = useState(() =>
        Array.isArray(initialSetting?.unsafeAmountFields) ? initialSetting.unsafeAmountFields : [],
    );
    const [rawAmountValues, setRawAmountValues] = useState(() => initialSetting?.rawAmountValues || {});
    const [fieldErrors, setFieldErrors] = useState({});
    const [submitError, setSubmitError] = useState('');
    const [submitStatus, setSubmitStatus] = useState(0);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            submittingRef.current = false;
            onSubmittingChangeRef.current?.(false);
        };
    }, []);

    useEffect(() => {
        const latestSetting = initialSettingRef.current;
        const nextValues = toFormValues(latestSetting);
        saveSeqRef.current += 1;
        setForm(nextValues);
        setBaseline(serializeForm(nextValues));
        setExists(Boolean(settingExistsRef.current));
        setUnsafeFields(Array.isArray(latestSetting?.unsafeAmountFields) ? latestSetting.unsafeAmountFields : []);
        setRawAmountValues(latestSetting?.rawAmountValues || {});
        setFieldErrors({});
        setSubmitError('');
        setSubmitStatus(0);
        submittingRef.current = false;
        setSubmitting(false);
        onSubmittingChangeRef.current?.(false);
    }, [originId, loadVersion]);

    const isDirty = useMemo(() => serializeForm(form) !== baseline, [form, baseline]);

    useEffect(() => {
        onDirtyChange?.(isDirty);
    }, [isDirty, onDirtyChange]);

    const courierOptions = useMemo(
        () => [
            ...getCourierOptions(),
            { value: CUSTOM_CODE_VALUE, label: 'کد سفارشی شرکت حمل (جدید/آینده)' },
        ],
        [],
    );

    const serviceOptions = useMemo(
        () => getServiceOptionsForCourier(form.useCustomCourier ? '' : form.courierCode),
        [form.courierCode, form.useCustomCourier],
    );

    const clearFieldError = (field) => {
        if (fieldErrors[field]) {
            setFieldErrors((prev) => ({ ...prev, [field]: '' }));
        }
        if (submitError) {
            setSubmitError('');
            setSubmitStatus(0);
        }
    };

    const handleCourierSelect = (selected) => {
        clearFieldError('courierCode');
        clearFieldError('serviceType');
        if (selected === CUSTOM_CODE_VALUE) {
            setForm((prev) => ({
                ...prev,
                useCustomCourier: true,
                courierCode: isKnownCourier(prev.courierCode) ? '' : prev.courierCode,
            }));
            return;
        }

        setForm((prev) => {
            const nextService = prev.serviceType && isCourierServiceCompatible(selected, prev.serviceType)
                ? prev.serviceType
                : '';
            return {
                ...prev,
                useCustomCourier: false,
                courierCode: selected,
                serviceType: nextService,
            };
        });
    };

    const handleAmountChange = (field) => (event) => {
        const value = event.target.value;
        setForm((prev) => ({ ...prev, [field]: value }));
        clearFieldError(field);
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!canManage || submittingRef.current) return;
        setSubmitError('');
        setSubmitStatus(0);

        const check = validateAndBuildOriginSettingPayload(form, { strictTypes: false });
        if (!check.ok) {
            setFieldErrors(check.fieldErrors || {});
            setSubmitError(check.error || 'مقادیر تنظیمات ارسال معتبر نیستند.');
            return;
        }

        // اگر مقدار ذخیره‌شده در API خارج از محدودهٔ امن JS باشد و کاربر مقدار جدیدی وارد نکرده باشد، از ارسال null ناخواسته جلوگیری می‌شود.
        const unresolvedUnsafe = unsafeFields.filter((key) => {
            if (key === 'packagingAmountInNoor') return false;
            return form[key] === '';
        });
        if (unresolvedUnsafe.length > 0) {
            setSubmitError(
                `مقدار ذخیره‌شده برای ${unresolvedUnsafe.map((k) => AMOUNT_LABELS[k] || k).join('، ')} خارج از محدودهٔ امن جاوااسکریپت است. برای جلوگیری از بازنویسی ناخواسته، ابتدا مقدار معتبر جدیدی وارد کنید یا از پنل فنی بررسی نمایید.`,
            );
            return;
        }

        setFieldErrors({});
        submittingRef.current = true;
        setSubmitting(true);
        onSubmittingChange?.(true);
        const requestedOriginId = originId;
        const seq = ++saveSeqRef.current;
        try {
            const res = await upsertAdminShippingOriginSettings({
                originId: requestedOriginId,
                payload: check.payload,
            });
            if (
                !mountedRef.current
                || saveSeqRef.current !== seq
                || (isActiveOriginRef && isActiveOriginRef.current !== requestedOriginId)
            ) {
                return;
            }
            if (!res.success) {
                setSubmitStatus(res.status || 0);
                if (res.fieldErrors) setFieldErrors(res.fieldErrors);
                setSubmitError(res.error || 'ذخیرهٔ تنظیمات ارسال انجام نشد.');
                return;
            }

            const savedValues = toFormValues(res.data);
            setForm(savedValues);
            setBaseline(serializeForm(savedValues));
            setExists(true);
            setUnsafeFields(Array.isArray(res.data?.unsafeAmountFields) ? res.data.unsafeAmountFields : []);
            setRawAmountValues(res.data?.rawAmountValues || {});
            onToast?.('تنظیمات ارسال مبدأ با موفقیت ذخیره شد.', 'success');
            onSaved?.(res.data, requestedOriginId);
        } finally {
            if (
                mountedRef.current
                && saveSeqRef.current === seq
                && (!isActiveOriginRef || isActiveOriginRef.current === requestedOriginId)
            ) {
                submittingRef.current = false;
                setSubmitting(false);
                onSubmittingChange?.(false);
            }
        }
    };

    if (loading) {
        return <AdminDrawerSkeleton label="در حال دریافت تنظیمات ارسال" />;
    }

    if (error) {
        return <AdminDrawerError message={error} onRetry={onRetry} />;
    }

    const disabled = !canManage || submitting;
    const isFixed = form.costMode === 'Fixed';
    const isPostexCost = form.costMode === 'Postex';
    const isPostexPackaging = form.packagingMode === 'Postex';
    const fixedAmountHint = isFixed
        ? 'عدد صحیح نامنفی (صفر مجاز است)'
        : isPostexCost
            ? 'اختیاری؛ هنگام اختلال استعلام پستکس، مقدار مثبت به‌عنوان نرخ جایگزین این مبدأ استفاده می‌شود. مقدار خالی یا صفر نرخ جایگزین ندارد (خالی با صفر متمایز است).'
            : 'در حالت ثابت الزامی و عدد صحیح نامنفی (صفر مجاز است). در حالت Postex اختیاری است و مقدار مثبت آن هنگام اختلال استعلام به‌عنوان نرخ جایگزین استفاده می‌شود؛ مقدار خالی یا صفر نرخ جایگزین ندارد.';
    const freeThresholdHint = form.freeShippingThresholdInNoor.trim() === '0'
        ? 'توجه: مقدار 0 یعنی همهٔ سفارش‌های فیزیکی این مبدأ رایگان ارسال می‌شوند (هزینهٔ ارسال و بسته‌بندی صفر می‌شود). برای غیرفعال‌کردن ارسال رایگان، فیلد را خالی بگذارید.'
        : 'خالی = بدون آستانهٔ ارسال رایگان؛ 0 = همهٔ سفارش‌های فیزیکی این مبدأ رایگان ارسال می‌شوند (خالی با صفر متمایز است).';
    const packagingAmountHint = isPostexPackaging
        ? 'حتی در حالت Postex الزامی است (عدد صحیح نامنفی؛ صفر مجاز است). هنگام اختلال استعلام آنلاین، این مبلغ دستی جایگزین هزینهٔ بسته‌بندی می‌شود و روش واقعی بسته‌بندی تغییر نمی‌کند.'
        : 'حتی در حالت Postex الزامی است (عدد صحیح نامنفی؛ صفر مجاز است). در حالت بسته‌بندی Postex هنگام اختلال استعلام آنلاین، این مبلغ دستی جایگزین هزینهٔ بسته‌بندی می‌شود.';
    const hasServiceMismatch = Boolean(
        !form.useCustomCourier
        && form.courierCode
        && form.serviceType
        && !isCourierServiceCompatible(form.courierCode, form.serviceType),
    );

    return (
        <form id={formId} className={styles.drawerForm} onSubmit={handleSubmit} noValidate>
            {submitError && (
                <AdminDrawerAlert variant="error">
                    <div className={styles.alertStack}>
                        <span>{submitError}</span>
                        {submitStatus === 409 && onRequestReload && (
                            <AdminButton
                                variant="secondary"
                                size="sm"
                                type="button"
                                onClick={onRequestReload}
                                disabled={disabled || drawerBusy}
                            >
                                بازخوانی اطلاعات
                            </AdminButton>
                        )}
                    </div>
                </AdminDrawerAlert>
            )}

            {unsafeFields.length > 0 && (
                <AdminDrawerAlert variant="warning">
                    مقدار دریافت‌شده از سامانهٔ مالی برای{' '}
                    <strong>{unsafeFields.map((key) => AMOUNT_LABELS[key] || key).join('، ')}</strong>{' '}
                    خارج از محدودهٔ امن عددی جاوااسکریپت است و برای جلوگیری از گردشدن بارگذاری نشده است.
                    {Object.keys(rawAmountValues).length > 0 && (
                        <div className={styles.codeText}>
                            {Object.entries(rawAmountValues)
                                .map(([k, v]) => `${k}: ${v}`)
                                .join(' | ')}
                        </div>
                    )}
                </AdminDrawerAlert>
            )}

            {!exists && (
                <p className={styles.formHint}>
                    برای این مبدأ هنوز تنظیمات ارسالی ثبت نشده است. لطفاً تمام فیلدهای الزامی را به‌صورت صریح انتخاب کنید. هیچ مقدار پیش‌فرضی اعمال نمی‌شود و وضعیت فعال‌بودن مبدأ تغییر نمی‌کند.
                </p>
            )}

            <AdminDrawerCard title="روش محاسبه و مبالغ ارسال">
                <div className={styles.formGrid}>
                    <AdminField label="روش محاسبهٔ هزینهٔ ارسال" required error={fieldErrors.costMode}>
                        <AdminSelect
                            value={form.costMode}
                            onChange={(val) => {
                                // تغییر حالت هزینه، مبلغ ثابت واردشده را پاک یا صفر نمی‌کند.
                                setForm((prev) => ({ ...prev, costMode: val }));
                                clearFieldError('costMode');
                                clearFieldError('fixedAmountInNoor');
                            }}
                            options={COST_MODE_OPTIONS}
                            placeholder="انتخاب روش محاسبه..."
                            ariaLabel="روش محاسبهٔ هزینهٔ ارسال"
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField
                        label="مبلغ ثابت ارسال (نور)"
                        htmlFor={fixedAmountId}
                        required={isFixed}
                        hint={fixedAmountHint}
                        error={fieldErrors.fixedAmountInNoor}
                    >
                        <AdminInput
                            id={fixedAmountId}
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            value={form.fixedAmountInNoor}
                            onChange={handleAmountChange('fixedAmountInNoor')}
                            placeholder={unsafeFields.includes('fixedAmountInNoor') ? 'خارج از محدوده امن' : 'مثلاً: 150000'}
                            hasError={Boolean(fieldErrors.fixedAmountInNoor)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField
                        label="آستانهٔ ارسال رایگان (نور - اختیاری)"
                        htmlFor={freeThresholdId}
                        hint={freeThresholdHint}
                        error={fieldErrors.freeShippingThresholdInNoor}
                    >
                        <AdminInput
                            id={freeThresholdId}
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            value={form.freeShippingThresholdInNoor}
                            onChange={handleAmountChange('freeShippingThresholdInNoor')}
                            placeholder={unsafeFields.includes('freeShippingThresholdInNoor') ? 'خارج از محدوده امن' : 'خالی = بدون آستانه'}
                            hasError={Boolean(fieldErrors.freeShippingThresholdInNoor)}
                            disabled={disabled}
                        />
                    </AdminField>
                </div>
            </AdminDrawerCard>

            <AdminDrawerCard title="بسته‌بندی و روش جمع‌آوری">
                <div className={styles.formGrid}>
                    <AdminField label="روش بسته‌بندی" required error={fieldErrors.packagingMode}>
                        <AdminSelect
                            value={form.packagingMode}
                            onChange={(val) => {
                                setForm((prev) => ({ ...prev, packagingMode: val }));
                                clearFieldError('packagingMode');
                            }}
                            options={PACKAGING_MODE_OPTIONS}
                            placeholder="انتخاب روش بسته‌بندی..."
                            ariaLabel="روش بسته‌بندی"
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField
                        label="مبلغ بسته‌بندی (نور)"
                        htmlFor={packagingAmountId}
                        required
                        hint={packagingAmountHint}
                        error={fieldErrors.packagingAmountInNoor}
                    >
                        <AdminInput
                            id={packagingAmountId}
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            value={form.packagingAmountInNoor}
                            onChange={handleAmountChange('packagingAmountInNoor')}
                            placeholder={unsafeFields.includes('packagingAmountInNoor') ? 'خارج از محدوده امن' : 'مثلاً: 0'}
                            hasError={Boolean(fieldErrors.packagingAmountInNoor)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField label="روش جمع‌آوری مرسوله" required error={fieldErrors.collectionType}>
                        <AdminSelect
                            value={form.collectionType}
                            onChange={(val) => {
                                setForm((prev) => ({ ...prev, collectionType: val }));
                                clearFieldError('collectionType');
                            }}
                            options={COLLECTION_TYPE_OPTIONS}
                            placeholder="انتخاب روش جمع‌آوری..."
                            ariaLabel="روش جمع‌آوری مرسوله"
                            disabled={disabled}
                        />
                    </AdminField>
                </div>
            </AdminDrawerCard>

            <AdminDrawerCard title="شرکت حمل و نوع سرویس">
                <div className={styles.formGrid}>
                    <AdminField label="شرکت حمل" required error={!form.useCustomCourier ? fieldErrors.courierCode : undefined}>
                        <AdminSelect
                            value={form.useCustomCourier ? CUSTOM_CODE_VALUE : form.courierCode}
                            onChange={handleCourierSelect}
                            options={courierOptions}
                            placeholder="انتخاب شرکت حمل..."
                            ariaLabel="شرکت حمل"
                            disabled={disabled}
                        />
                    </AdminField>

                    {form.useCustomCourier ? (
                        <AdminField
                            label="کد سفارشی شرکت حمل"
                            htmlFor={customCourierId}
                            required
                            hint="حروف بزرگ انگلیسی، عدد و _ (شروع با حرف، حداکثر ۳۲ کاراکتر)"
                            error={fieldErrors.courierCode}
                        >
                            <AdminInput
                                id={customCourierId}
                                dir="ltr"
                                value={form.courierCode}
                                maxLength={DISPATCH_CODE_MAX_LENGTH}
                                onChange={(e) => {
                                    setForm((prev) => ({ ...prev, courierCode: e.target.value }));
                                    clearFieldError('courierCode');
                                }}
                                hasError={Boolean(fieldErrors.courierCode)}
                                disabled={disabled}
                            />
                        </AdminField>
                    ) : null}

                    {form.useCustomCourier ? (
                        <AdminField
                            label="کد نوع سرویس"
                            htmlFor={customServiceId}
                            required
                            hint="حروف بزرگ انگلیسی، عدد و _ (شروع با حرف، حداکثر ۳۲ کاراکتر)"
                            error={fieldErrors.serviceType}
                        >
                            <AdminInput
                                id={customServiceId}
                                dir="ltr"
                                value={form.serviceType}
                                maxLength={DISPATCH_CODE_MAX_LENGTH}
                                onChange={(e) => {
                                    setForm((prev) => ({ ...prev, serviceType: e.target.value }));
                                    clearFieldError('serviceType');
                                }}
                                hasError={Boolean(fieldErrors.serviceType)}
                                disabled={disabled}
                            />
                        </AdminField>
                    ) : (
                        <AdminField
                            label="نوع سرویس"
                            required
                            hint={
                                hasServiceMismatch
                                    ? `سرویس فعلی «${form.serviceType}» با شرکت انتخاب‌شده سازگار نیست.`
                                    : undefined
                            }
                            error={fieldErrors.serviceType}
                        >
                            <AdminSelect
                                value={serviceOptions.some((opt) => opt.value === form.serviceType) ? form.serviceType : ''}
                                onChange={(val) => {
                                    setForm((prev) => ({ ...prev, serviceType: val }));
                                    clearFieldError('serviceType');
                                }}
                                options={serviceOptions}
                                placeholder={form.courierCode ? 'انتخاب نوع سرویس...' : 'ابتدا شرکت حمل را انتخاب کنید'}
                                ariaLabel="نوع سرویس"
                                disabled={disabled || !form.courierCode}
                            />
                        </AdminField>
                    )}
                </div>
            </AdminDrawerCard>

            {canManage && (
                <div className={styles.drawerFooterActions}>
                    <AdminButton
                        variant="primary"
                        type="submit"
                        loading={submitting}
                        disabled={submitting}
                    >
                        {exists ? 'ذخیرهٔ تنظیمات ارسال' : 'ثبت تنظیمات ارسال'}
                    </AdminButton>
                </div>
            )}
        </form>
    );
}
