'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import AdminButton from '@/components/admin/Shared/AdminButton';
import AdminConfirmDialog from '@/components/admin/Shared/AdminConfirmDialog';
import { AdminDrawerAlert, AdminDrawerCard, AdminDrawerError, AdminDrawerSkeleton } from '@/components/admin/Shared/AdminDrawer';
import { AdminField, AdminInput, AdminTextarea } from '@/components/admin/Shared/AdminField';
import { updateAdminShippingOriginSenderProfile } from '@/lib/admin/adminByeMoneyClient';
import {
    SENDER_FIELD_LIMITS,
    isSampleSenderProfileData,
    validateAndBuildSenderProfilePayload,
} from '@/lib/shippingOriginSettings';
import styles from './Shipping.module.scss';

function toFormValues(profile) {
    if (!profile || typeof profile !== 'object') {
        return {
            firstName: '',
            lastName: '',
            mobileNo: '',
            telephoneNo: '',
            companyName: '',
            nationalCode: '',
            address: '',
            cityId: '',
            cityName: '',
            postCode: '',
            lat: '',
            lon: '',
        };
    }

    return {
        firstName: profile.firstName ?? '',
        lastName: profile.lastName ?? '',
        mobileNo: profile.mobileNo ?? '',
        telephoneNo: profile.telephoneNo ?? '',
        companyName: profile.companyName ?? '',
        nationalCode: profile.nationalCode ?? '',
        address: profile.address ?? '',
        cityId: profile.cityId === null || profile.cityId === undefined ? '' : String(profile.cityId),
        cityName: profile.cityName ?? '',
        postCode: profile.postCode ?? '',
        // حفظ دقیق 0 در برابر null
        lat: profile.lat === null || profile.lat === undefined ? '' : String(profile.lat),
        lon: profile.lon === null || profile.lon === undefined ? '' : String(profile.lon),
    };
}

function serializeForm(values) {
    return JSON.stringify(values);
}

export default function SenderProfileForm({
    originId,
    isOriginActive = false,
    initialProfile = null,
    isSampleFromServer = false,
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
    const firstNameId = useId();
    const lastNameId = useId();
    const mobileNoId = useId();
    const telephoneNoId = useId();
    const companyNameId = useId();
    const nationalCodeId = useId();
    const cityIdId = useId();
    const cityNameId = useId();
    const postCodeId = useId();
    const addressId = useId();
    const latId = useId();
    const lonId = useId();

    const submittingRef = useRef(false);
    const mountedRef = useRef(true);
    const saveSeqRef = useRef(0);
    const initialProfileRef = useRef(initialProfile);
    initialProfileRef.current = initialProfile;
    const onSubmittingChangeRef = useRef(onSubmittingChange);
    onSubmittingChangeRef.current = onSubmittingChange;

    const [form, setForm] = useState(() => toFormValues(initialProfile));
    const [baseline, setBaseline] = useState(() => serializeForm(toFormValues(initialProfile)));
    const [hasSavedProfile, setHasSavedProfile] = useState(Boolean(initialProfile));
    const [fieldErrors, setFieldErrors] = useState({});
    const [submitError, setSubmitError] = useState('');
    const [submitStatus, setSubmitStatus] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const [confirmClearOpen, setConfirmClearOpen] = useState(false);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            submittingRef.current = false;
            onSubmittingChangeRef.current?.(false);
        };
    }, []);

    useEffect(() => {
        const latestProfile = initialProfileRef.current;
        const nextValues = toFormValues(latestProfile);
        saveSeqRef.current += 1;
        setForm(nextValues);
        setBaseline(serializeForm(nextValues));
        setHasSavedProfile(Boolean(latestProfile));
        setFieldErrors({});
        setSubmitError('');
        setSubmitStatus(0);
        setConfirmClearOpen(false);
        submittingRef.current = false;
        setSubmitting(false);
        onSubmittingChangeRef.current?.(false);
    }, [originId, loadVersion]);

    const isDirty = useMemo(() => serializeForm(form) !== baseline, [form, baseline]);

    useEffect(() => {
        onDirtyChange?.(isDirty);
    }, [isDirty, onDirtyChange]);

    const sampleDetected = isSampleFromServer || isSampleSenderProfileData(form);

    const handleChange = (field) => (event) => {
        const value = event.target.value;
        setForm((prev) => ({ ...prev, [field]: value }));
        if (fieldErrors[field]) {
            setFieldErrors((prev) => ({ ...prev, [field]: '' }));
        }
        if (submitError) {
            setSubmitError('');
            setSubmitStatus(0);
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!canManage || submittingRef.current) return;
        setSubmitError('');
        setSubmitStatus(0);

        const check = validateAndBuildSenderProfilePayload(form, { strictTypes: false });
        if (!check.ok) {
            setFieldErrors(check.fieldErrors || {});
            setSubmitError(check.error || 'اطلاعات فرستنده معتبر نیست.');
            return;
        }

        setFieldErrors({});
        submittingRef.current = true;
        setSubmitting(true);
        onSubmittingChange?.(true);
        const requestedOriginId = originId;
        const seq = ++saveSeqRef.current;
        try {
            const res = await updateAdminShippingOriginSenderProfile({
                originId: requestedOriginId,
                senderProfile: check.payload,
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
                setSubmitError(res.error || 'ذخیرهٔ اطلاعات فرستنده انجام نشد.');
                return;
            }

            const savedValues = toFormValues(res.data?.senderProfile ?? check.payload);
            setForm(savedValues);
            setBaseline(serializeForm(savedValues));
            setHasSavedProfile(Boolean(res.data?.senderProfile));
            onToast?.('اطلاعات فرستنده با موفقیت ذخیره شد.', 'success');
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

    const handleConfirmClear = async () => {
        if (!canManage || submittingRef.current) return;
        submittingRef.current = true;
        setSubmitting(true);
        onSubmittingChange?.(true);
        setSubmitError('');
        setSubmitStatus(0);
        const requestedOriginId = originId;
        const seq = ++saveSeqRef.current;
        try {
            const res = await updateAdminShippingOriginSenderProfile({
                originId: requestedOriginId,
                senderProfile: null,
            });
            if (
                !mountedRef.current
                || saveSeqRef.current !== seq
                || (isActiveOriginRef && isActiveOriginRef.current !== requestedOriginId)
            ) {
                return;
            }
            if (!res.success) {
                setConfirmClearOpen(false);
                setSubmitStatus(res.status || 0);
                setSubmitError(res.error || 'پاک‌کردن اطلاعات فرستنده انجام نشد.');
                return;
            }

            const clearedValues = toFormValues(null);
            setForm(clearedValues);
            setBaseline(serializeForm(clearedValues));
            setHasSavedProfile(false);
            setConfirmClearOpen(false);
            setFieldErrors({});
            onToast?.('اطلاعات فرستنده حذف شد.', 'success');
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
        return <AdminDrawerSkeleton label="در حال دریافت اطلاعات فرستنده" />;
    }

    if (error) {
        return <AdminDrawerError message={error} onRetry={onRetry} />;
    }

    const disabled = !canManage || submitting;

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

            {sampleDetected && (
                <AdminDrawerAlert variant="warning">
                    اطلاعات فرستنده به‌عنوان «پروفایل نمونه» تشخیص داده شده است. تا زمانی که نشانی و شماره‌های واقعی ثبت نشوند، امکان فعال‌سازی این مبدأ وجود ندارد.
                </AdminDrawerAlert>
            )}

            {!hasSavedProfile && (
                <p className={styles.formHint}>
                    برای این مبدأ هنوز اطلاعات فرستنده ثبت نشده است. ذخیرهٔ این فرم باعث فعال‌سازی خودکار مبدأ نمی‌شود.
                </p>
            )}

            <AdminDrawerCard title="مشخصات هویتی و تماس">
                <div className={styles.formGrid}>
                    <AdminField label="نام" htmlFor={firstNameId} required error={fieldErrors.firstName}>
                        <AdminInput
                            id={firstNameId}
                            value={form.firstName}
                            onChange={handleChange('firstName')}
                            maxLength={SENDER_FIELD_LIMITS.firstName}
                            hasError={Boolean(fieldErrors.firstName)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField label="نام خانوادگی" htmlFor={lastNameId} required error={fieldErrors.lastName}>
                        <AdminInput
                            id={lastNameId}
                            value={form.lastName}
                            onChange={handleChange('lastName')}
                            maxLength={SENDER_FIELD_LIMITS.lastName}
                            hasError={Boolean(fieldErrors.lastName)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField label="شماره موبایل" htmlFor={mobileNoId} required error={fieldErrors.mobileNo}>
                        <AdminInput
                            id={mobileNoId}
                            value={form.mobileNo}
                            onChange={handleChange('mobileNo')}
                            maxLength={SENDER_FIELD_LIMITS.mobileNo}
                            dir="ltr"
                            hasError={Boolean(fieldErrors.mobileNo)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField label="تلفن ثابت" htmlFor={telephoneNoId} required error={fieldErrors.telephoneNo}>
                        <AdminInput
                            id={telephoneNoId}
                            value={form.telephoneNo}
                            onChange={handleChange('telephoneNo')}
                            maxLength={SENDER_FIELD_LIMITS.telephoneNo}
                            dir="ltr"
                            hasError={Boolean(fieldErrors.telephoneNo)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField label="نام شرکت (اختیاری)" htmlFor={companyNameId} error={fieldErrors.companyName}>
                        <AdminInput
                            id={companyNameId}
                            value={form.companyName}
                            onChange={handleChange('companyName')}
                            maxLength={SENDER_FIELD_LIMITS.companyName}
                            hasError={Boolean(fieldErrors.companyName)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField label="کد ملی (اختیاری)" htmlFor={nationalCodeId} error={fieldErrors.nationalCode}>
                        <AdminInput
                            id={nationalCodeId}
                            value={form.nationalCode}
                            onChange={handleChange('nationalCode')}
                            maxLength={SENDER_FIELD_LIMITS.nationalCode}
                            dir="ltr"
                            hasError={Boolean(fieldErrors.nationalCode)}
                            disabled={disabled}
                        />
                    </AdminField>
                </div>
            </AdminDrawerCard>

            <AdminDrawerCard title="نشانی و مختصات جمع‌آوری">
                <div className={styles.formGrid}>
                    <AdminField label="شناسهٔ شهر پستکس (cityId)" htmlFor={cityIdId} required error={fieldErrors.cityId}>
                        <AdminInput
                            id={cityIdId}
                            type="text"
                            inputMode="numeric"
                            dir="ltr"
                            value={form.cityId}
                            onChange={handleChange('cityId')}
                            hasError={Boolean(fieldErrors.cityId)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField label="نام شهر" htmlFor={cityNameId} required error={fieldErrors.cityName}>
                        <AdminInput
                            id={cityNameId}
                            value={form.cityName}
                            onChange={handleChange('cityName')}
                            maxLength={SENDER_FIELD_LIMITS.cityName}
                            hasError={Boolean(fieldErrors.cityName)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField label="کد پستی (اختیاری)" htmlFor={postCodeId} error={fieldErrors.postCode}>
                        <AdminInput
                            id={postCodeId}
                            value={form.postCode}
                            onChange={handleChange('postCode')}
                            maxLength={SENDER_FIELD_LIMITS.postCode}
                            dir="ltr"
                            hasError={Boolean(fieldErrors.postCode)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <div className={styles.fullSpan}>
                        <AdminField label="نشانی کامل" htmlFor={addressId} required error={fieldErrors.address}>
                            <AdminTextarea
                                id={addressId}
                                rows={3}
                                value={form.address}
                                onChange={handleChange('address')}
                                maxLength={SENDER_FIELD_LIMITS.address}
                                hasError={Boolean(fieldErrors.address)}
                                disabled={disabled}
                            />
                        </AdminField>
                    </div>

                    <AdminField
                        label="عرض جغرافیایی / Lat (اختیاری)"
                        htmlFor={latId}
                        hint="بازهٔ معتبر: ۹۰- تا ۹۰ (با Lon هم‌زمان ثبت یا خالی شود)"
                        error={fieldErrors.lat}
                    >
                        <AdminInput
                            id={latId}
                            type="text"
                            inputMode="decimal"
                            dir="ltr"
                            value={form.lat}
                            onChange={handleChange('lat')}
                            hasError={Boolean(fieldErrors.lat)}
                            disabled={disabled}
                        />
                    </AdminField>

                    <AdminField
                        label="طول جغرافیایی / Lon (اختیاری)"
                        htmlFor={lonId}
                        hint="بازهٔ معتبر: ۱۸۰- تا ۱۸۰ (با Lat هم‌زمان ثبت یا خالی شود)"
                        error={fieldErrors.lon}
                    >
                        <AdminInput
                            id={lonId}
                            type="text"
                            inputMode="decimal"
                            dir="ltr"
                            value={form.lon}
                            onChange={handleChange('lon')}
                            hasError={Boolean(fieldErrors.lon)}
                            disabled={disabled}
                        />
                    </AdminField>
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
                        ذخیرهٔ اطلاعات فرستنده
                    </AdminButton>

                    {hasSavedProfile && (
                        <AdminButton
                            variant="danger"
                            type="button"
                            icon={Trash2}
                            onClick={() => setConfirmClearOpen(true)}
                            disabled={submitting}
                        >
                            حذف اطلاعات فرستنده
                        </AdminButton>
                    )}
                </div>
            )}

            <AdminConfirmDialog
                isOpen={confirmClearOpen}
                onClose={() => {
                    if (!submitting) setConfirmClearOpen(false);
                }}
                onConfirm={handleConfirmClear}
                title="تأیید حذف اطلاعات فرستنده"
                message={
                    isOriginActive
                        ? 'این مبدأ در حال حاضر فعال است؛ سامانهٔ مالی اجازهٔ حذف اطلاعات فرستنده از مبدأ فعال را نمی‌دهد. آیا مایل به ارسال درخواست هستید؟'
                        : 'آیا از حذف کامل اطلاعات فرستندهٔ این مبدأ مطمئن هستید؟'
                }
                confirmLabel="حذف اطلاعات"
                variant="danger"
                loading={submitting}
            />
        </form>
    );
}
