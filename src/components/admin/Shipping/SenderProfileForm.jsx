'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import AdminButton from '@/components/admin/Shared/AdminButton';
import AdminConfirmDialog from '@/components/admin/Shared/AdminConfirmDialog';
import { AdminDrawerAlert, AdminDrawerCard, AdminDrawerError, AdminDrawerSkeleton } from '@/components/admin/Shared/AdminDrawer';
import { AdminField, AdminInput, AdminTextarea } from '@/components/admin/Shared/AdminField';
import AdminSelect from '@/components/admin/Shared/AdminSelect';
import {
    listAdminGeographyProvinceCities,
    listAdminGeographyProvinces,
    updateAdminShippingOriginSenderProfile,
} from '@/lib/admin/adminByeMoneyClient';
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
            provinceId: '',
            internalCityId: '',
            postCode: '',
            lat: '',
            lon: '',
        };
    }

    const isMatched = profile.cityMatchStatus === 'Matched'
        && typeof profile.provinceId === 'string' && profile.provinceId.trim() !== ''
        && typeof profile.internalCityId === 'string' && profile.internalCityId.trim() !== '';

    return {
        firstName: profile.firstName ?? '',
        lastName: profile.lastName ?? '',
        mobileNo: profile.mobileNo ?? '',
        telephoneNo: profile.telephoneNo ?? '',
        companyName: profile.companyName ?? '',
        nationalCode: profile.nationalCode ?? '',
        address: profile.address ?? '',
        provinceId: isMatched ? profile.provinceId : '',
        internalCityId: isMatched ? profile.internalCityId : '',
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
    const postCodeId = useId();
    const addressId = useId();
    const latId = useId();
    const lonId = useId();

    const submittingRef = useRef(false);
    const mountedRef = useRef(true);
    const saveSeqRef = useRef(0);
    const provincesAbortRef = useRef(null);
    const citiesAbortRef = useRef(null);
    const provincesReqRef = useRef(0);
    const citiesReqRef = useRef(0);
    const initialProfileRef = useRef(initialProfile);
    initialProfileRef.current = initialProfile;
    const onSubmittingChangeRef = useRef(onSubmittingChange);
    onSubmittingChangeRef.current = onSubmittingChange;

    const [form, setForm] = useState(() => toFormValues(initialProfile));
    const [baseline, setBaseline] = useState(() => serializeForm(toFormValues(initialProfile)));
    const [hasSavedProfile, setHasSavedProfile] = useState(Boolean(initialProfile));
    const [savedCityInfo, setSavedCityInfo] = useState(() => (initialProfile ? {
        cityId: initialProfile.cityId ?? null,
        cityName: initialProfile.cityName ?? '',
        provinceId: initialProfile.provinceId ?? null,
        internalCityId: initialProfile.internalCityId ?? null,
        cityMatchStatus: initialProfile.cityMatchStatus ?? 'Unmapped',
    } : null));
    const [provinces, setProvinces] = useState([]);
    const [provincesLoading, setProvincesLoading] = useState(false);
    const [provincesError, setProvincesError] = useState('');
    const [cities, setCities] = useState([]);
    const [citiesLoading, setCitiesLoading] = useState(false);
    const [citiesError, setCitiesError] = useState('');
    const [fieldErrors, setFieldErrors] = useState({});
    const [submitError, setSubmitError] = useState('');
    const [submitStatus, setSubmitStatus] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const [confirmClearOpen, setConfirmClearOpen] = useState(false);

    const loadProvinces = useCallback(async () => {
        if (provincesAbortRef.current) provincesAbortRef.current.abort();
        const controller = new AbortController();
        provincesAbortRef.current = controller;
        const reqId = ++provincesReqRef.current;

        setProvincesLoading(true);
        setProvincesError('');
        try {
            const res = await listAdminGeographyProvinces({ signal: controller.signal });
            if (!mountedRef.current || reqId !== provincesReqRef.current) return;
            if (!res.success) {
                setProvincesError(res.error || 'دریافت فهرست استان‌ها ناموفق بود.');
                return;
            }
            setProvinces(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            if (err?.name === 'AbortError') return;
            if (mountedRef.current && reqId === provincesReqRef.current) {
                setProvincesError('خطا در دریافت فهرست استان‌ها.');
            }
        } finally {
            if (mountedRef.current && reqId === provincesReqRef.current) {
                setProvincesLoading(false);
            }
        }
    }, []);

    const loadCities = useCallback(async (provinceId) => {
        if (citiesAbortRef.current) citiesAbortRef.current.abort();
        if (!provinceId) {
            citiesReqRef.current += 1;
            setCities([]);
            setCitiesError('');
            setCitiesLoading(false);
            return;
        }
        const controller = new AbortController();
        citiesAbortRef.current = controller;
        const reqId = ++citiesReqRef.current;

        setCitiesLoading(true);
        setCitiesError('');
        try {
            const res = await listAdminGeographyProvinceCities({ provinceId, signal: controller.signal });
            if (!mountedRef.current || reqId !== citiesReqRef.current) return;
            if (!res.success) {
                setCities([]);
                setCitiesError(res.error || 'دریافت فهرست شهرهای استان ناموفق بود.');
                return;
            }
            setCities(Array.isArray(res.data) ? res.data : []);
        } catch (err) {
            if (err?.name === 'AbortError') return;
            if (mountedRef.current && reqId === citiesReqRef.current) {
                setCities([]);
                setCitiesError('خطا در دریافت فهرست شهرهای استان.');
            }
        } finally {
            if (mountedRef.current && reqId === citiesReqRef.current) {
                setCitiesLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        mountedRef.current = true;
        loadProvinces();
        return () => {
            mountedRef.current = false;
            submittingRef.current = false;
            if (provincesAbortRef.current) provincesAbortRef.current.abort();
            if (citiesAbortRef.current) citiesAbortRef.current.abort();
            onSubmittingChangeRef.current?.(false);
        };
    }, [loadProvinces]);

    useEffect(() => {
        const latestProfile = initialProfileRef.current;
        const nextValues = toFormValues(latestProfile);
        saveSeqRef.current += 1;
        setForm(nextValues);
        setBaseline(serializeForm(nextValues));
        setHasSavedProfile(Boolean(latestProfile));
        setSavedCityInfo(latestProfile ? {
            cityId: latestProfile.cityId ?? null,
            cityName: latestProfile.cityName ?? '',
            provinceId: latestProfile.provinceId ?? null,
            internalCityId: latestProfile.internalCityId ?? null,
            cityMatchStatus: latestProfile.cityMatchStatus ?? 'Unmapped',
        } : null);
        setFieldErrors({});
        setSubmitError('');
        setSubmitStatus(0);
        setConfirmClearOpen(false);
        submittingRef.current = false;
        setSubmitting(false);
        onSubmittingChangeRef.current?.(false);
    }, [originId, loadVersion]);

    useEffect(() => {
        loadCities(form.provinceId);
    }, [form.provinceId, loadCities]);

    const isDirty = useMemo(() => serializeForm(form) !== baseline, [form, baseline]);

    useEffect(() => {
        onDirtyChange?.(isDirty);
    }, [isDirty, onDirtyChange]);

    const sampleDetected = isSampleFromServer || isSampleSenderProfileData({
        ...form,
        cityName: savedCityInfo?.cityName ?? '',
    });

    const hasCityDiscrepancy = Boolean(
        hasSavedProfile
        && savedCityInfo
        && savedCityInfo.cityMatchStatus !== 'Matched',
    );

    const provinceOptions = useMemo(
        () => provinces.map((p) => ({ value: p.id, label: p.name })),
        [provinces],
    );

    const cityOptions = useMemo(
        () => cities.map((c) => ({
            value: c.id,
            label: c.postexCode > 0 ? `${c.name} (کد پستکس: ${c.postexCode})` : c.name,
        })),
        [cities],
    );

    const selectedCity = useMemo(
        () => cities.find((c) => c.id === form.internalCityId) ?? null,
        [cities, form.internalCityId],
    );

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

    const handleProvinceChange = (nextProvinceId) => {
        setForm((prev) => {
            if (prev.provinceId === nextProvinceId) return prev;
            return { ...prev, provinceId: nextProvinceId, internalCityId: '' };
        });
        setFieldErrors((prev) => ({ ...prev, provinceId: '', internalCityId: '' }));
        if (submitError) {
            setSubmitError('');
            setSubmitStatus(0);
        }
    };

    const handleCityChange = (nextCityId) => {
        setForm((prev) => ({ ...prev, internalCityId: nextCityId }));
        if (fieldErrors.internalCityId) {
            setFieldErrors((prev) => ({ ...prev, internalCityId: '' }));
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

            const savedProfile = res.data?.senderProfile ?? null;
            const savedValues = toFormValues(savedProfile);
            setForm(savedValues);
            setBaseline(serializeForm(savedValues));
            setHasSavedProfile(Boolean(savedProfile));
            setSavedCityInfo(savedProfile ? {
                cityId: savedProfile.cityId ?? null,
                cityName: savedProfile.cityName ?? '',
                provinceId: savedProfile.provinceId ?? null,
                internalCityId: savedProfile.internalCityId ?? null,
                cityMatchStatus: savedProfile.cityMatchStatus ?? 'Unmapped',
            } : null);
            if (res.data?.catalogSyncSucceeded === false) {
                setSubmitError('اطلاعات فرستنده ذخیره شد، اما همگام‌سازی با فروشگاه انجام نشد. پس از رفع اختلال، مبدأ را دوباره ویرایش و ذخیره کنید.');
            } else {
                onToast?.('اطلاعات فرستنده با موفقیت ذخیره شد.', 'success');
            }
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
            setSavedCityInfo(null);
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
                {hasCityDiscrepancy && (
                    <AdminDrawerAlert variant="warning">
                        شهر ذخیره‌شدهٔ قبلی ({savedCityInfo.cityName || 'نامشخص'} / کد {savedCityInfo.cityId ?? '—'}) با مرجع جغرافیایی بای‌مانی تطابق قطعی ندارد. بدون بازنویسی خودکار، لطفاً استان و شهر را مجدداً انتخاب کنید.
                    </AdminDrawerAlert>
                )}

                {provincesError && (
                    <AdminDrawerAlert variant="error">
                        <div className={styles.alertStack}>
                            <span>{provincesError}</span>
                            <AdminButton
                                variant="secondary"
                                size="sm"
                                type="button"
                                onClick={loadProvinces}
                                disabled={provincesLoading}
                            >
                                تلاش مجدد دریافت استان‌ها
                            </AdminButton>
                        </div>
                    </AdminDrawerAlert>
                )}

                {citiesError && form.provinceId && (
                    <AdminDrawerAlert variant="error">
                        <div className={styles.alertStack}>
                            <span>{citiesError}</span>
                            <AdminButton
                                variant="secondary"
                                size="sm"
                                type="button"
                                onClick={() => loadCities(form.provinceId)}
                                disabled={citiesLoading}
                            >
                                تلاش مجدد دریافت شهرها
                            </AdminButton>
                        </div>
                    </AdminDrawerAlert>
                )}

                <div className={styles.formGrid}>
                    <AdminField label="استان" required error={fieldErrors.provinceId}>
                        <AdminSelect
                            value={form.provinceId}
                            onChange={handleProvinceChange}
                            options={provinceOptions}
                            placeholder={provincesLoading ? 'در حال دریافت استان‌ها...' : 'انتخاب استان...'}
                            ariaLabel="انتخاب استان فرستنده"
                            disabled={disabled || provincesLoading || provinceOptions.length === 0}
                        />
                    </AdminField>

                    <AdminField
                        label="شهر"
                        required
                        hint={selectedCity?.postexCode > 0 ? `لینک‌شده به کد پستکس: ${selectedCity.postexCode}` : undefined}
                        error={fieldErrors.internalCityId}
                    >
                        <AdminSelect
                            value={form.internalCityId}
                            onChange={handleCityChange}
                            options={cityOptions}
                            placeholder={
                                !form.provinceId
                                    ? 'ابتدا استان را انتخاب کنید'
                                    : citiesLoading
                                        ? 'در حال دریافت شهرها...'
                                        : 'انتخاب شهر...'
                            }
                            ariaLabel="انتخاب شهر فرستنده"
                            disabled={disabled || !form.provinceId || citiesLoading || cityOptions.length === 0}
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
