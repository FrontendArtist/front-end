'use client';

import { useState, useEffect, useRef } from 'react';
import { signIn, useSession, getSession } from 'next-auth/react';
import { getStrapiBaseUrl } from '@/lib/api';
import { validatePhoneNumber, normalizeDigits } from '@/lib/phoneUtils';
import styles from './AuthForm.module.scss';

const OTP_LENGTH = 4;

/**
 * کامپوننت مشترک و مستقل فرم احراز هویت
 * قابل استفاده در مودال لاگین، صفحه ارتباط با استاد، صفحه تسویه‌حساب و ...
 */
export default function AuthForm({
    title = 'ورود / ثبت‌نام',
    subtitle = 'شماره موبایل خود را وارد کنید',
    icon = null,
    onSuccess,
    className = '',
}) {
    const [authStep, setAuthStep] = useState('phone'); // 'phone' | 'otp' | 'password' | 'register' | 'profile'
    const [phone, setPhone] = useState('');
    const [otpDigits, setOtpDigits] = useState(() => Array(OTP_LENGTH).fill(''));
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [resending, setResending] = useState(false);
    const [resendCooldown, setResendCooldown] = useState(0);
    const [resendNotice, setResendNotice] = useState('');
    const [error, setError] = useState('');

    const { update: updateSession } = useSession();
    const otpInputRefs = useRef([]);

    const resetOtp = () => setOtpDigits(Array(OTP_LENGTH).fill(''));

    const focusOtpInput = (index) => {
        const target = otpInputRefs.current[index];
        if (target) target.focus();
    };

    const isResendTimerActive = authStep === 'otp' && resendCooldown > 0;

    useEffect(() => {
        if (!isResendTimerActive) return;

        const timer = setInterval(() => {
            setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);

        return () => clearInterval(timer);
    }, [isResendTimerActive]);

    const formatCountdown = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    };

    const handlePhoneSubmit = async (e) => {
        e.preventDefault();
        setError('');

        const validation = validatePhoneNumber(phone);
        if (!validation.valid) {
            setError(validation.message);
            return;
        }

        const cleanPhone = validation.formatted;
        setPhone(cleanPhone);
        setLoading(true);

        try {
            const strapiUrl = getStrapiBaseUrl();
            const checkRes = await fetch(`${strapiUrl}/api/auth/check-phone`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phoneNumber: cleanPhone }),
            });

            const checkData = await checkRes.json();
            if (!checkRes.ok) {
                throw new Error(checkData?.error?.message || checkData?.error || 'خطا در بررسی شماره');
            }

            if (checkData.isIranian) {
                const sendRes = await fetch(`${strapiUrl}/api/auth/otp/send`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ phoneNumber: cleanPhone }),
                });

                const sendData = await sendRes.json();
                if (!sendRes.ok) {
                    throw new Error(sendData?.error?.message || sendData?.error || 'خطا در ارسال کد تایید');
                }

                resetOtp();
                setResendNotice('');
                setResendCooldown(Number(sendData?.resendCooldownSeconds) || 60);
                setAuthStep('otp');
            } else {
                if (checkData.userExists && checkData.hasPassword) {
                    setPassword('');
                    setAuthStep('password');
                } else {
                    setPassword('');
                    setConfirmPassword('');
                    setFirstName('');
                    setLastName('');
                    setAuthStep('register');
                }
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleResendOTP = async () => {
        if (loading || resending || resendCooldown > 0) return;
        setError('');
        setResendNotice('');
        setResending(true);

        try {
            const strapiUrl = getStrapiBaseUrl();
            const sendRes = await fetch(`${strapiUrl}/api/auth/otp/send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phoneNumber: phone }),
            });

            const sendData = await sendRes.json();
            if (sendRes.status === 429 && Number(sendData?.error?.retryAfterSeconds) > 0) {
                setResendCooldown(Math.ceil(Number(sendData.error.retryAfterSeconds)));
                throw new Error(sendData?.error?.message || 'لطفاً برای ارسال مجدد کمی صبر کنید');
            }
            if (!sendRes.ok) {
                throw new Error(sendData?.error?.message || sendData?.error || 'خطا در ارسال مجدد کد تایید');
            }

            resetOtp();
            setResendNotice('کد تایید جدید ارسال شد.');
            setResendCooldown(Number(sendData?.resendCooldownSeconds) || 60);
            focusOtpInput(0);
        } catch (err) {
            setError(err.message);
        } finally {
            setResending(false);
        }
    };

    const handleOtpChange = (index, rawValue) => {
        const digits = rawValue.replace(/\D/g, '');

        if (!digits) {
            setOtpDigits((prev) => {
                const next = [...prev];
                next[index] = '';
                return next;
            });
            return;
        }

        if (digits.length === 1) {
            setOtpDigits((prev) => {
                const next = [...prev];
                next[index] = digits;
                return next;
            });
            if (index < OTP_LENGTH - 1) {
                focusOtpInput(index + 1);
            }
            return;
        }

        // پشتیبانی از autofill پیامکی یا جایگزینی رقم موجود
        const startIndex = digits.length >= OTP_LENGTH ? 0 : index;
        const incoming =
            digits.length < OTP_LENGTH && otpDigits[index] && digits[0] === otpDigits[index]
                ? digits.slice(1)
                : digits;

        setOtpDigits((prev) => {
            const next = startIndex === 0 ? Array(OTP_LENGTH).fill('') : [...prev];
            for (let i = 0; i < incoming.length && startIndex + i < OTP_LENGTH; i++) {
                next[startIndex + i] = incoming[i];
            }
            return next;
        });

        const nextFocus = Math.min(startIndex + incoming.length, OTP_LENGTH - 1);
        focusOtpInput(nextFocus);
    };

    const handleOtpKeyDown = (index, e) => {
        if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
            e.preventDefault();
            setOtpDigits((prev) => {
                const next = [...prev];
                next[index - 1] = '';
                return next;
            });
            focusOtpInput(index - 1);
        } else if (e.key === 'ArrowLeft' && index > 0) {
            e.preventDefault();
            focusOtpInput(index - 1);
        } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
            e.preventDefault();
            focusOtpInput(index + 1);
        }
    };

    const handleOtpPaste = (e) => {
        e.preventDefault();
        const pasted = (e.clipboardData?.getData('text') || '')
            .replace(/\D/g, '')
            .slice(0, OTP_LENGTH);
        if (!pasted) return;

        const next = Array(OTP_LENGTH).fill('');
        for (let i = 0; i < pasted.length; i++) {
            next[i] = pasted[i];
        }
        setOtpDigits(next);
        focusOtpInput(Math.min(pasted.length, OTP_LENGTH - 1));
    };

    const handleOTPSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setResendNotice('');

        const cleanOtp = normalizeDigits(otpDigits.join(''));
        if (!cleanOtp || cleanOtp.length !== OTP_LENGTH) {
            setError('کد تایید باید ۴ رقم باشد');
            return;
        }

        setLoading(true);

        try {
            const result = await signIn('otp-login', {
                phoneNumber: phone,
                otpCode: cleanOtp,
                redirect: false,
            });

            if (result?.error) {
                throw new Error('کد تایید نامعتبر یا منقضی شده است');
            }

            // بررسی تکمیل بودن اطلاعات پروفایل
            const freshSession = await getSession();
            const userFirstName = freshSession?.user?.firstName || '';
            const userLastName = freshSession?.user?.lastName || '';

            if (!userFirstName.trim() || !userLastName.trim()) {
                setFirstName(userFirstName);
                setLastName(userLastName);
                setAuthStep('profile');
            } else {
                if (onSuccess) onSuccess();
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handlePasswordLogin = async (e) => {
        e.preventDefault();
        setError('');

        if (!password) {
            setError('لطفاً رمز عبور خود را وارد کنید');
            return;
        }

        setLoading(true);

        try {
            const result = await signIn('password-login', {
                phoneNumber: phone,
                password: password,
                isRegister: 'false',
                redirect: false,
            });

            if (result?.error) {
                throw new Error('رمز عبور وارد شده نادرست است');
            }

            // بررسی تکمیل بودن اطلاعات پروفایل
            const freshSession = await getSession();
            const userFirstName = freshSession?.user?.firstName || '';
            const userLastName = freshSession?.user?.lastName || '';

            if (!userFirstName.trim() || !userLastName.trim()) {
                setFirstName(userFirstName);
                setLastName(userLastName);
                setAuthStep('profile');
            } else {
                if (onSuccess) onSuccess();
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handlePasswordRegister = async (e) => {
        e.preventDefault();
        setError('');

        if (!password || password.length < 6) {
            setError('رمز عبور باید حداقل ۶ کاراکتر باشد');
            return;
        }

        if (password !== confirmPassword) {
            setError('تکرار رمز عبور با رمز عبور مطابقت ندارد');
            return;
        }

        setLoading(true);

        try {
            const result = await signIn('password-login', {
                phoneNumber: phone,
                password: password,
                isRegister: 'true',
                firstName: firstName.trim(),
                lastName: lastName.trim(),
                redirect: false,
            });

            if (result?.error) {
                throw new Error(result.error);
            }

            // بررسی تکمیل بودن اطلاعات پروفایل بعد از ثبت‌نام
            const freshSession = await getSession();
            const userFirstName = freshSession?.user?.firstName || firstName.trim();
            const userLastName = freshSession?.user?.lastName || lastName.trim();

            if (!userFirstName.trim() || !userLastName.trim()) {
                setFirstName(userFirstName);
                setLastName(userLastName);
                setAuthStep('profile');
            } else {
                if (onSuccess) onSuccess();
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleProfileSubmit = async (e) => {
        e.preventDefault();
        setError('');

        if (!firstName.trim()) {
            setError('لطفاً نام خود را وارد کنید');
            return;
        }
        if (!lastName.trim()) {
            setError('لطفاً نام خانوادگی خود را وارد کنید');
            return;
        }

        setLoading(true);

        try {
            const sessionData = await updateSession();
            const userId = sessionData?.user?.id;
            const jwt = sessionData?.user?.jwt;

            if (!userId || !jwt) throw new Error('خطا در دریافت اطلاعات کاربر');

            const strapiUrl = getStrapiBaseUrl();
            const res = await fetch(`${strapiUrl}/api/users/${userId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${jwt}`,
                },
                body: JSON.stringify({ firstName: firstName.trim(), lastName: lastName.trim() }),
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData?.error?.message || 'خطا در ذخیره اطلاعات');
            }

            // آپدیت session با نام جدید
            await updateSession({ firstName: firstName.trim(), lastName: lastName.trim() });

            if (onSuccess) onSuccess();
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleBackToPhone = () => {
        setAuthStep('phone');
        resetOtp();
        setResendCooldown(0);
        setResendNotice('');
        setPassword('');
        setConfirmPassword('');
        setFirstName('');
        setLastName('');
        setError('');
    };

    return (
        <div className={`${styles.card} ${className}`.trim()}>
            {icon && <div className={styles.iconWrapper}>{icon}</div>}

            {/* ── مرحله ۱: شماره تلفن ── */}
            {authStep === 'phone' && (
                <div className={styles.content}>
                    <h2 className={styles.title}>{title}</h2>
                    <p className={styles.description}>{subtitle}</p>

                    <form onSubmit={handlePhoneSubmit} className={styles.form} autoComplete="off">
                        <div className={styles.inputGroup}>
                            <label htmlFor="auth-phone" className={styles.label}>
                                شماره موبایل
                            </label>
                            <input
                                type="tel"
                                id="auth-phone"
                                name="phone_number_input"
                                autoComplete="off"
                                className={styles.input}
                                placeholder="09123456789"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                disabled={loading}
                                dir="ltr"
                                autoFocus
                            />
                        </div>

                        {error && <div className={styles.error}>{error}</div>}

                        <button type="submit" className={styles.submitButton} disabled={loading}>
                            {loading ? 'در حال بررسی...' : 'ادامه'}
                        </button>
                    </form>
                </div>
            )}

            {/* ── مرحله ۲ (شماره ایرانی): کد تایید پیامکی ── */}
            {authStep === 'otp' && (
                <div className={styles.content}>
                    <h2 className={styles.title}>تایید شماره موبایل</h2>
                    <p className={styles.description}>
                        کد ۴ رقمی ارسال شده به شماره <span className={styles.phoneDisplay}>{phone}</span> را وارد کنید
                    </p>

                    <form onSubmit={handleOTPSubmit} className={styles.form} autoComplete="off">
                        <div className={styles.inputGroup}>
                            <label htmlFor="auth-otp-0" className={styles.label}>کد تایید</label>
                            <div
                                className={styles.otpContainer}
                                role="group"
                                aria-label="کد تایید ۴ رقمی"
                                dir="ltr"
                            >
                                {otpDigits.map((digit, index) => (
                                    <input
                                        key={index}
                                        ref={(el) => {
                                            otpInputRefs.current[index] = el;
                                        }}
                                        type="text"
                                        inputMode="numeric"
                                        pattern="[0-9]*"
                                        id={`auth-otp-${index}`}
                                        name={`otp_code_digit_${index}`}
                                        autoComplete={index === 0 ? 'one-time-code' : 'off'}
                                        aria-label={`رقم ${index + 1} از ${OTP_LENGTH}`}
                                        className={`${styles.otpInput} ${digit ? styles.otpInputFilled : ''}`.trim()}
                                        value={digit}
                                        onChange={(e) => handleOtpChange(index, e.target.value)}
                                        onKeyDown={(e) => handleOtpKeyDown(index, e)}
                                        onPaste={handleOtpPaste}
                                        onFocus={(e) => e.target.select()}
                                        disabled={loading || resending}
                                        dir="ltr"
                                        autoFocus={index === 0}
                                    />
                                ))}
                            </div>
                        </div>

                        {resendNotice && <div className={styles.notice}>{resendNotice}</div>}
                        {error && <div className={styles.error}>{error}</div>}

                        <div className={styles.resendSection}>
                            {resendCooldown > 0 ? (
                                <p className={styles.countdownText}>
                                    ارسال مجدد کد تا{' '}
                                    <span className={styles.countdownTimer}>
                                        {formatCountdown(resendCooldown)}
                                    </span>{' '}
                                    دیگر
                                </p>
                            ) : (
                                <button
                                    type="button"
                                    className={styles.resendButton}
                                    onClick={handleResendOTP}
                                    disabled={loading || resending}
                                >
                                    {resending ? 'در حال ارسال مجدد...' : 'ارسال مجدد کد'}
                                </button>
                            )}
                        </div>

                        <button type="submit" className={styles.submitButton} disabled={loading || resending}>
                            {loading ? 'در حال تایید...' : 'تایید و ورود'}
                        </button>

                        <button
                            type="button"
                            className={styles.backButton}
                            onClick={handleBackToPhone}
                            disabled={loading || resending}
                        >
                            بازگشت به وارد کردن شماره
                        </button>
                    </form>
                </div>
            )}

            {/* ── مرحله ۳ (شماره خارجی ثبت‌شده): ورود با رمز عبور ── */}
            {authStep === 'password' && (
                <div className={styles.content}>
                    <h2 className={styles.title}>ورود با رمز عبور</h2>
                    <p className={styles.description}>
                        رمز عبور حساب شماره <span className={styles.phoneDisplay}>{phone}</span> را وارد کنید
                    </p>

                    <form onSubmit={handlePasswordLogin} className={styles.form} autoComplete="off">
                        <div className={styles.inputGroup}>
                            <label htmlFor="auth-password" className={styles.label}>رمز عبور</label>
                            <div className={styles.passwordWrapper}>
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    id="auth-password"
                                    name="user_login_password"
                                    autoComplete="new-password"
                                    className={styles.input}
                                    placeholder="رمز عبور"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    disabled={loading}
                                    dir="ltr"
                                    autoFocus
                                />
                                <button
                                    type="button"
                                    className={styles.eyeButton}
                                    onClick={() => setShowPassword(!showPassword)}
                                    tabIndex={-1}
                                >
                                    {showPassword ? (
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                            <line x1="1" y1="1" x2="23" y2="23" />
                                        </svg>
                                    ) : (
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                            <circle cx="12" cy="12" r="3" />
                                        </svg>
                                    )}
                                </button>
                            </div>
                        </div>

                        {error && <div className={styles.error}>{error}</div>}

                        <button type="submit" className={styles.submitButton} disabled={loading}>
                            {loading ? 'در حال ورود...' : 'ورود به حساب'}
                        </button>

                        <button
                            type="button"
                            className={styles.backButton}
                            onClick={handleBackToPhone}
                            disabled={loading}
                        >
                            بازگشت به وارد کردن شماره
                        </button>
                    </form>
                </div>
            )}

            {/* ── مرحله ۴ (شماره خارجی جدید): ثبت‌نام با رمز عبور ── */}
            {authStep === 'register' && (
                <div className={styles.content}>
                    <h2 className={styles.title}>ثبت‌نام کاربر بین‌الملل</h2>
                    <p className={styles.description}>
                        تعیین رمز عبور برای شماره <span className={styles.phoneDisplay}>{phone}</span>
                    </p>

                    <form onSubmit={handlePasswordRegister} className={styles.form} autoComplete="off">
                        <div className={styles.inputGroup}>
                            <label htmlFor="auth-fname" className={styles.label}>نام (اختیاری)</label>
                            <input
                                type="text"
                                id="auth-fname"
                                name="reg_first_name"
                                autoComplete="off"
                                className={styles.input}
                                placeholder="نام"
                                value={firstName}
                                onChange={(e) => setFirstName(e.target.value)}
                                disabled={loading}
                            />
                        </div>

                        <div className={styles.inputGroup}>
                            <label htmlFor="auth-lname" className={styles.label}>نام خانوادگی (اختیاری)</label>
                            <input
                                type="text"
                                id="auth-lname"
                                name="reg_last_name"
                                autoComplete="off"
                                className={styles.input}
                                placeholder="نام خانوادگی"
                                value={lastName}
                                onChange={(e) => setLastName(e.target.value)}
                                disabled={loading}
                            />
                        </div>

                        <div className={styles.inputGroup}>
                            <label htmlFor="auth-reg-pass" className={styles.label}>رمز عبور (حداقل ۶ کاراکتر)</label>
                            <div className={styles.passwordWrapper}>
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    id="auth-reg-pass"
                                    name="reg_new_password"
                                    autoComplete="new-password"
                                    className={styles.input}
                                    placeholder="رمز عبور"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    disabled={loading}
                                    dir="ltr"
                                />
                                <button
                                    type="button"
                                    className={styles.eyeButton}
                                    onClick={() => setShowPassword(!showPassword)}
                                    tabIndex={-1}
                                >
                                    {showPassword ? (
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                            <line x1="1" y1="1" x2="23" y2="23" />
                                        </svg>
                                    ) : (
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                            <circle cx="12" cy="12" r="3" />
                                        </svg>
                                    )}
                                </button>
                            </div>
                        </div>

                        <div className={styles.inputGroup}>
                            <label htmlFor="auth-reg-confirm" className={styles.label}>تکرار رمز عبور</label>
                            <input
                                type={showPassword ? 'text' : 'password'}
                                id="auth-reg-confirm"
                                name="reg_confirm_password"
                                autoComplete="new-password"
                                className={styles.input}
                                placeholder="تکرار رمز عبور"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                disabled={loading}
                                dir="ltr"
                            />
                        </div>

                        {error && <div className={styles.error}>{error}</div>}

                        <button type="submit" className={styles.submitButton} disabled={loading}>
                            {loading ? 'در حال ثبت‌نام...' : 'ثبت‌نام و ورود'}
                        </button>

                        <button
                            type="button"
                            className={styles.backButton}
                            onClick={handleBackToPhone}
                            disabled={loading}
                        >
                            بازگشت به وارد کردن شماره
                        </button>
                    </form>
                </div>
            )}

            {/* ── مرحله تکمیل پروفایل: نام و نام خانوادگی ── */}
            {authStep === 'profile' && (
                <div className={styles.content}>
                    <h2 className={styles.title}>تکمیل پروفایل</h2>
                    <p className={styles.description}>
                        برای ادامه، لطفاً نام و نام خانوادگی خود را وارد کنید
                    </p>

                    <form onSubmit={handleProfileSubmit} className={styles.form} autoComplete="off">
                        <div className={styles.inputGroup}>
                            <label htmlFor="profile-fname" className={styles.label}>نام</label>
                            <input
                                type="text"
                                id="profile-fname"
                                name="profile_first_name"
                                autoComplete="off"
                                className={styles.input}
                                placeholder="نام"
                                value={firstName}
                                onChange={(e) => setFirstName(e.target.value)}
                                disabled={loading}
                                autoFocus
                            />
                        </div>

                        <div className={styles.inputGroup}>
                            <label htmlFor="profile-lname" className={styles.label}>نام خانوادگی</label>
                            <input
                                type="text"
                                id="profile-lname"
                                name="profile_last_name"
                                autoComplete="off"
                                className={styles.input}
                                placeholder="نام خانوادگی"
                                value={lastName}
                                onChange={(e) => setLastName(e.target.value)}
                                disabled={loading}
                            />
                        </div>

                        {error && <div className={styles.error}>{error}</div>}

                        <button type="submit" className={styles.submitButton} disabled={loading}>
                            {loading ? 'در حال ذخیره...' : 'ذخیره و ورود به حساب'}
                        </button>
                    </form>
                </div>
            )}
        </div>
    );
}
