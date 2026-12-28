'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Globe2 } from 'lucide-react';
import AdminModal from '@/components/admin/Shared/AdminModal';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminField, AdminInput } from '@/components/admin/Shared/AdminField';
import styles from './Shipping.module.scss';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CODE_MAX_LENGTH = 50;
const DISPLAY_NAME_MAX_LENGTH = 200;

export default function ShippingRegionModal({
    isOpen,
    mode = 'edit',
    region = null,
    onClose,
    onSubmit,
}) {
    const formId = useId();
    const codeInputId = useId();
    const displayNameInputId = useId();
    const activeCheckboxId = useId();
    const submittingRef = useRef(false);

    const isCreate = mode === 'create';

    const [code, setCode] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [isActive, setIsActive] = useState(false);
    const [fieldErrors, setFieldErrors] = useState({});
    const [submitError, setSubmitError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        if (!isCreate && !region) return;
        submittingRef.current = false;
        setSubmitting(false);
        setSubmitError('');
        setFieldErrors({});
        if (isCreate) {
            setCode('');
            setDisplayName('');
            setIsActive(false);
        } else {
            setCode(region.code || '');
            setDisplayName(region.displayName || '');
            setIsActive(Boolean(region.isActive));
        }
    }, [isOpen, isCreate, region]);

    const validate = () => {
        const nextErrors = {};
        const trimmedCode = code.trim();
        const trimmedName = displayName.trim();

        if (isCreate) {
            if (!trimmedCode) {
                nextErrors.code = 'کد منطقه (slug) الزامی است.';
            } else if (trimmedCode.length > CODE_MAX_LENGTH) {
                nextErrors.code = `کد منطقه نباید بیش از ${CODE_MAX_LENGTH} کاراکتر باشد.`;
            } else if (!SLUG_PATTERN.test(trimmedCode)) {
                nextErrors.code = 'کد منطقه فقط باید شامل حروف کوچک انگلیسی، عدد و خط تیره باشد (مثلاً central یا north-west).';
            }
        }

        if (!trimmedName) {
            nextErrors.displayName = 'عنوان نمایشی منطقه الزامی است.';
        } else if (trimmedName.length > DISPLAY_NAME_MAX_LENGTH) {
            nextErrors.displayName = `عنوان نمایشی نباید بیش از ${DISPLAY_NAME_MAX_LENGTH} کاراکتر باشد.`;
        }

        setFieldErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submittingRef.current || (!isCreate && !region)) return;
        setSubmitError('');

        if (!validate()) return;

        submittingRef.current = true;
        setSubmitting(true);
        try {
            const payload = isCreate
                ? {
                    code: code.trim(),
                    displayName: displayName.trim(),
                    isActive,
                }
                : {
                    regionId: region.id,
                    displayName: displayName.trim(),
                    isActive,
                };
            const result = await onSubmit(payload);
            if (!result?.success) {
                setSubmitError(
                    result?.error
                    || (isCreate ? 'ایجاد منطقهٔ ارسال ناموفق بود.' : 'ذخیرهٔ تغییرات منطقه ناموفق بود.'),
                );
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
            title={isCreate ? 'ایجاد منطقهٔ ارسال' : 'ویرایش منطقهٔ ارسال'}
            icon={Globe2}
            size="sm"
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
                        {isCreate ? 'ایجاد منطقه' : 'ذخیرهٔ تغییرات'}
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

                {isCreate ? (
                    <AdminField
                        label="کد منطقه (code)"
                        htmlFor={codeInputId}
                        required
                        hint="فقط حروف کوچک انگلیسی، عدد و خط تیره؛ حداکثر ۵۰ کاراکتر. پس از ایجاد قابل تغییر نیست."
                        error={fieldErrors.code}
                    >
                        <AdminInput
                            id={codeInputId}
                            value={code}
                            onChange={(e) => {
                                setCode(e.target.value);
                                if (fieldErrors.code) {
                                    setFieldErrors((prev) => ({ ...prev, code: '' }));
                                }
                            }}
                            placeholder="مثلاً: central"
                            dir="ltr"
                            maxLength={CODE_MAX_LENGTH}
                            hasError={Boolean(fieldErrors.code)}
                            disabled={submitting}
                        />
                    </AdminField>
                ) : (
                    <AdminField
                        label="کد منطقه (code)"
                        hint="کد منطقه توسط سامانهٔ مالی مدیریت می‌شود و قابل تغییر نیست."
                    >
                        <div className={styles.readOnlyValue} dir="ltr">{region?.code || ''}</div>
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
                        placeholder={isCreate ? 'مثلاً: مرکز' : undefined}
                        maxLength={DISPLAY_NAME_MAX_LENGTH}
                        hasError={Boolean(fieldErrors.displayName)}
                        disabled={submitting}
                    />
                </AdminField>

                <label htmlFor={activeCheckboxId} className={styles.checkboxRow}>
                    <input
                        id={activeCheckboxId}
                        type="checkbox"
                        className={styles.checkboxInput}
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                        disabled={submitting}
                    />
                    <span>منطقه فعال باشد</span>
                </label>

                {isCreate && (
                    <p className={styles.formHint}>
                        منطقهٔ جدید تا زمان فعال‌سازی و داشتن حداقل یک مبدأ ارسال فعال، در فیلتر فروشگاه نمایش داده نمی‌شود.
                    </p>
                )}

                {!isCreate && region && region.activeOriginCount > 0 && !isActive && (
                    <p className={styles.formHint}>
                        این منطقه دارای مبدأ فعال است و برای غیرفعال‌کردن آن باید ابتدا مبدأهای فعال را غیرفعال یا جابه‌جا کنید.
                    </p>
                )}
            </form>
        </AdminModal>
    );
}
