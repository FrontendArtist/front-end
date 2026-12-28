'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import AdminModal from '@/components/admin/Shared/AdminModal';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminField, AdminInput } from '@/components/admin/Shared/AdminField';
import AdminSelect from '@/components/admin/Shared/AdminSelect';
import styles from './Shipping.module.scss';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ORIGIN_ID_MAX_LENGTH = 50;
const DISPLAY_NAME_MAX_LENGTH = 200;

export default function ShippingOriginModal({
    isOpen,
    mode = 'create',
    origin = null,
    regions = [],
    onClose,
    onSubmit,
}) {
    const formId = useId();
    const originIdInputId = useId();
    const displayNameInputId = useId();
    const submittingRef = useRef(false);

    const isEdit = mode === 'edit' && Boolean(origin);

    const [originId, setOriginId] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [regionId, setRegionId] = useState('');
    const [fieldErrors, setFieldErrors] = useState({});
    const [submitError, setSubmitError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        submittingRef.current = false;
        setSubmitting(false);
        setSubmitError('');
        setFieldErrors({});
        if (isEdit) {
            setOriginId(origin.originId || '');
            setDisplayName(origin.displayName || '');
            setRegionId(origin.regionId || '');
        } else {
            setOriginId('');
            setDisplayName('');
            setRegionId('');
        }
    }, [isOpen, isEdit, origin]);

    const regionOptions = regions.map((r) => ({
        value: r.id,
        label: r.isActive ? r.displayName : `${r.displayName} (غیرفعال)`,
    }));

    const validate = () => {
        const nextErrors = {};
        const trimmedOriginId = originId.trim();
        const trimmedName = displayName.trim();

        if (!isEdit) {
            if (!trimmedOriginId) {
                nextErrors.originId = 'شناسهٔ مبدأ (slug) الزامی است.';
            } else if (trimmedOriginId.length > ORIGIN_ID_MAX_LENGTH) {
                nextErrors.originId = `شناسهٔ مبدأ نباید بیش از ${ORIGIN_ID_MAX_LENGTH} کاراکتر باشد.`;
            } else if (!SLUG_PATTERN.test(trimmedOriginId)) {
                nextErrors.originId = 'شناسهٔ مبدأ فقط باید شامل حروف کوچک انگلیسی، عدد و خط تیره باشد (مثلاً ramsar یا north-west).';
            }
        }

        if (!trimmedName) {
            nextErrors.displayName = 'عنوان نمایشی مبدأ الزامی است.';
        } else if (trimmedName.length > DISPLAY_NAME_MAX_LENGTH) {
            nextErrors.displayName = `عنوان نمایشی نباید بیش از ${DISPLAY_NAME_MAX_LENGTH} کاراکتر باشد.`;
        }

        if (!regionId) {
            nextErrors.regionId = 'انتخاب منطقه الزامی است.';
        }

        setFieldErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submittingRef.current) return;
        setSubmitError('');

        if (!validate()) return;

        submittingRef.current = true;
        setSubmitting(true);
        try {
            const result = await onSubmit({
                originId: originId.trim(),
                displayName: displayName.trim(),
                regionId,
            });
            if (!result?.success) {
                setSubmitError(result?.error || 'ذخیرهٔ اطلاعات مبدأ ناموفق بود.');
            }
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
    };

    const handleSafeClose = () => {
        if (submitting) return;
        onClose();
    };

    return (
        <AdminModal
            isOpen={isOpen}
            onClose={handleSafeClose}
            title={isEdit ? 'ویرایش مبدأ ارسال' : 'ایجاد مبدأ ارسال'}
            icon={MapPin}
            size="md"
            closeOnOverlay={!submitting}
            footer={(
                <>
                    <AdminButton variant="secondary" onClick={handleSafeClose} disabled={submitting}>
                        انصراف
                    </AdminButton>
                    <AdminButton
                        variant="primary"
                        type="submit"
                        form={formId}
                        loading={submitting}
                    >
                        {isEdit ? 'ذخیرهٔ تغییرات' : 'ایجاد مبدأ'}
                    </AdminButton>
                </>
            )}
        >
            <form id={formId} className={styles.form} onSubmit={handleSubmit} noValidate>
                {submitError && (
                    <div className={styles.inlineError} role="alert">
                        {submitError}
                    </div>
                )}

                {!isEdit && (
                    <p className={styles.formHint}>
                        مبدأ جدید به‌صورت غیرفعال ایجاد می‌شود. پس از ایجاد، می‌توانید استان، شهر (لینک‌شده به کد پستکس)، اطلاعات فرستنده و تنظیمات ارسال آن را از بخش «فرستنده و تنظیمات» تکمیل کنید.
                    </p>
                )}

                {isEdit ? (
                    <AdminField
                        label="شناسهٔ پایدار مبدأ (originId)"
                        hint="شناسهٔ مبدأ پس از ایجاد قابل تغییر نیست."
                    >
                        <div className={styles.readOnlyValue} dir="ltr">{originId}</div>
                    </AdminField>
                ) : (
                    <AdminField
                        label="شناسهٔ پایدار مبدأ (originId)"
                        htmlFor={originIdInputId}
                        required
                        hint="فقط حروف کوچک انگلیسی، عدد و خط تیره؛ حداکثر ۵۰ کاراکتر."
                        error={fieldErrors.originId}
                    >
                        <AdminInput
                            id={originIdInputId}
                            value={originId}
                            onChange={(e) => {
                                setOriginId(e.target.value);
                                if (fieldErrors.originId) {
                                    setFieldErrors((prev) => ({ ...prev, originId: '' }));
                                }
                            }}
                            placeholder="مثلاً: rasht"
                            dir="ltr"
                            maxLength={ORIGIN_ID_MAX_LENGTH}
                            hasError={Boolean(fieldErrors.originId)}
                            disabled={submitting}
                        />
                    </AdminField>
                )}

                <AdminField
                    label="عنوان نمایشی"
                    htmlFor={displayNameInputId}
                    required
                    error={fieldErrors.displayName}
                >
                    <AdminInput
                        id={displayNameInputId}
                        value={displayName}
                        onChange={(e) => {
                            setDisplayName(e.target.value);
                            if (fieldErrors.displayName) {
                                setFieldErrors((prev) => ({ ...prev, displayName: '' }));
                            }
                        }}
                        placeholder="مثلاً: رشت"
                        maxLength={DISPLAY_NAME_MAX_LENGTH}
                        hasError={Boolean(fieldErrors.displayName)}
                        disabled={submitting}
                    />
                </AdminField>

                <AdminField
                    label="منطقهٔ ارسال"
                    required
                    error={fieldErrors.regionId}
                >
                    <AdminSelect
                        value={regionId}
                        onChange={(val) => {
                            setRegionId(val);
                            if (fieldErrors.regionId) {
                                setFieldErrors((prev) => ({ ...prev, regionId: '' }));
                            }
                        }}
                        options={regionOptions}
                        placeholder="انتخاب منطقه..."
                        ariaLabel="انتخاب منطقهٔ ارسال"
                        disabled={submitting || regionOptions.length === 0}
                    />
                </AdminField>
            </form>
        </AdminModal>
    );
}
