'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Globe2 } from 'lucide-react';
import AdminModal from '@/components/admin/Shared/AdminModal';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminField, AdminInput } from '@/components/admin/Shared/AdminField';
import styles from './Shipping.module.scss';

const DISPLAY_NAME_MAX_LENGTH = 200;

export default function ShippingRegionModal({
    isOpen,
    region = null,
    onClose,
    onSubmit,
}) {
    const formId = useId();
    const displayNameInputId = useId();
    const activeCheckboxId = useId();
    const submittingRef = useRef(false);

    const [displayName, setDisplayName] = useState('');
    const [isActive, setIsActive] = useState(true);
    const [fieldError, setFieldError] = useState('');
    const [submitError, setSubmitError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen || !region) return;
        submittingRef.current = false;
        setSubmitting(false);
        setSubmitError('');
        setFieldError('');
        setDisplayName(region.displayName || '');
        setIsActive(Boolean(region.isActive));
    }, [isOpen, region]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submittingRef.current || !region) return;
        setSubmitError('');

        const trimmedName = displayName.trim();
        if (!trimmedName) {
            setFieldError('عنوان نمایشی منطقه الزامی است.');
            return;
        }
        if (trimmedName.length > DISPLAY_NAME_MAX_LENGTH) {
            setFieldError(`عنوان نمایشی نباید بیش از ${DISPLAY_NAME_MAX_LENGTH} کاراکتر باشد.`);
            return;
        }
        setFieldError('');

        submittingRef.current = true;
        setSubmitting(true);
        try {
            const result = await onSubmit({
                regionId: region.id,
                displayName: trimmedName,
                isActive,
            });
            if (!result?.success) {
                setSubmitError(result?.error || 'ذخیرهٔ تغییرات منطقه ناموفق بود.');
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
            title="ویرایش منطقهٔ ارسال"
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
                        ذخیرهٔ تغییرات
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

                <AdminField
                    label="کد منطقه (code)"
                    hint="کد منطقه توسط سامانهٔ مالی مدیریت می‌شود و قابل تغییر نیست."
                >
                    <div className={styles.readOnlyValue} dir="ltr">{region?.code || ''}</div>
                </AdminField>

                <AdminField
                    label="عنوان نمایشی"
                    htmlFor={displayNameInputId}
                    required
                    error={fieldError}
                >
                    <AdminInput
                        id={displayNameInputId}
                        value={displayName}
                        onChange={(e) => {
                            setDisplayName(e.target.value);
                            if (fieldError) setFieldError('');
                        }}
                        maxLength={DISPLAY_NAME_MAX_LENGTH}
                        hasError={Boolean(fieldError)}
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

                {region && region.activeOriginCount > 0 && !isActive && (
                    <p className={styles.formHint}>
                        این منطقه دارای مبدأ فعال است و برای غیرفعال‌کردن آن باید ابتدا مبدأهای فعال را غیرفعال یا جابه‌جا کنید.
                    </p>
                )}
            </form>
        </AdminModal>
    );
}
