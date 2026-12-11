'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Breadcrumb from '@/components/ui/BreadCrumb/Breadcrumb';
import CardSkeletonHorizontal from '@/components/ui/Skeleton/CardSkeletonHorizontal';
import DiscountCouponInput from '@/components/cart/DiscountCouponInput/DiscountCouponInput';
import EmptyCartState from '@/components/cart/EmptyCartState/EmptyCartState';
import { formatPrice } from '@/lib/formatters';
import {
    useCartStore,
    selectTotalPrice,
    selectCouponDiscount,
    selectFinalTotalPrice,
    selectItemsCount,
    selectItemLevelDiscount,
    selectDeductedAmount,
} from '@/store/useCartStore';
import useAuthStore from '@/store/authStore';
import { executeOnlinePayment } from '@/lib/checkoutService';
import usePaymentProcessing from '@/hooks/usePaymentProcessing';
import { checkPaymentConnection, invalidatePaymentConnection } from '@/lib/client/paymentConnection';
import styles from './Cart.module.scss';

/**
 * صفحه سبد خرید
 * نمایش لیست کامل اقلام سبد خرید با قابلیت مدیریت تعداد و مشاهده فاکتور نهایی
 * 
 * ویژگی‌ها:
 * - جداسازی محصولات و دوره‌ها
 * - کنترلر تعداد برای محصولات
 * - حذف آیتم‌ها
 * - سیستم پیشرفته و امن کد تخفیف
 * - نمایش خلاصه سفارش در Sidebar
 * - Empty state برای سبد خالی
 * - Hydration safe
 */
export default function CartPage() {
    /**
     * Hydration Fix
     * برای جلوگیری از مشکل عدم تطابق سرور و کلاینت
     * تا زمانی که کامپوننت mount نشده، چیزی نمایش نمی‌دهیم
     */
    const [isHydrated, setIsHydrated] = useState(false);

    useEffect(() => {
        setIsHydrated(true);
    }, []);

    const router = useRouter();
    const { status } = useSession();
    const openAuthModal = useAuthStore((state) => state.openAuthModal);

    const [isProcessing, setIsProcessing] = usePaymentProcessing();
    const [errorMessage, setErrorMessage] = useState(null);
    const [isCheckingVpn, setIsCheckingVpn] = useState(false);

    // دریافت داده‌ها و توابع از Store
    const items = useCartStore((state) => state.items);
    const updateQuantity = useCartStore((state) => state.updateQuantity);
    const removeItem = useCartStore((state) => state.removeItemManually);
    const appliedCoupon = useCartStore((state) => state.appliedCoupon);
    const totalPrice = useCartStore(selectTotalPrice);
    const couponDiscount = useCartStore(selectCouponDiscount);
    const itemLevelDiscount = useCartStore(selectItemLevelDiscount);
    const deductedAmount = useCartStore(selectDeductedAmount);
    const finalTotalPrice = useCartStore(selectFinalTotalPrice);
    const itemsCount = useCartStore(selectItemsCount);
    const removalError = useCartStore((state) => state.removalError);

    // آیا محصول فیزیکی نیازمند آدرس پستی در سبد وجود دارد؟
    const hasPhysicalProducts = items.some((item) => item.type === 'product');

    /**
     * شروع پرداخت آنلاین برای دوره‌های آموزشی
     */
    const handleStartPayment = async () => {
        setIsProcessing(true);
        if (errorMessage && errorMessage.includes('فیلترشکن')) {
            invalidatePaymentConnection();
        }
        setErrorMessage(null);
        try {
            await executeOnlinePayment({
                items,
                finalTotalPrice,
                appliedCoupon,
                couponDiscount,
                shippingAddress: null,
                router,
            });
        } catch (err) {
            console.error('Payment Error:', err);
            setErrorMessage(err.message || 'خطا در ارتباط با درگاه پرداخت. لطفاً مجدداً تلاش کنید.');
            setIsProcessing(false);
        }
    };

    /**
     * بررسی مجدد اتصال و وضعیت فیلترشکن
     */
    const handleRecheckVpn = async () => {
        if (isCheckingVpn) return;
        setIsCheckingVpn(true);
        try {
            const result = await checkPaymentConnection({ refresh: true });
            if (result?.isVpn === false) {
                setErrorMessage(null);
            } else if (result?.isVpn === true) {
                setErrorMessage('فیلترشکن شما روشن است');
            } else {
                setErrorMessage(null);
            }
        } catch {
            setErrorMessage(null);
        } finally {
            setIsCheckingVpn(false);
        }
    };

    /**
     * هندلر اصلی دکمه ادامه خرید / پرداخت
     */
    const handleProceed = () => {
        if (hasPhysicalProducts) {
            // برای محصول فیزیکی نیاز به آدرس در /checkout داریم
            if (status === 'authenticated') {
                router.push('/checkout');
            } else {
                openAuthModal(() => {
                    router.push('/checkout');
                });
            }
        } else {
            // برای دوره‌های آموزشی، مستقیماً پرداخت آنلاین انجام می‌شود
            if (status === 'authenticated') {
                handleStartPayment();
            } else {
                openAuthModal(() => {
                    handleStartPayment();
                });
            }
        }
    };

    /**
     * هندلر افزایش تعداد محصول
     */
    const handleIncrement = (itemId, currentQuantity) => {
        updateQuantity(itemId, currentQuantity + 1);
    };

    /**
     * هندلر کاهش تعداد محصول
     * اگر تعداد به 0 برسد، آیتم حذف می‌شود
     */
    const handleDecrement = (itemId, currentQuantity) => {
        if (currentQuantity > 1) {
            updateQuantity(itemId, currentQuantity - 1);
        } else {
            removeItem(itemId);
        }
    };

    /**
     * هندلر حذف آیتم از سبد
     */
    const handleRemove = (itemId) => {
        removeItem(itemId);
    };

    /**
     * ساخت URL صحیح برای محصولات بر اساس اطلاعات دسته‌بندی
     * اگر اطلاعات category موجود باشد، URL کامل با دسته‌بندی می‌سازد
     * در غیر این صورت، از مسیر قدیمی استفاده می‌کند (که redirect می‌شود)
     * 
     * @param {Object} item - آیتم محصول از سبد خرید
     * @returns {string} - مسیر URL برای محصول
     */
    const constructProductUrl = (item) => {
        // اگر اطلاعات دسته‌بندی موجود نیست، از مسیر قدیمی استفاده می‌کنیم
        if (!item.categorySlug) {
            return `/product/${item.slug}`;
        }

        // اگر زیردسته هم موجود باشد
        if (item.subcategorySlug) {
            return `/products/${item.categorySlug}/${item.subcategorySlug}/${item.slug}`;
        }

        // فقط دسته اصلی موجود است
        return `/products/${item.categorySlug}/${item.slug}`;
    };

    // تا زمان hydration، loading نمایش می‌دهیم
    if (!isHydrated) {
        return (
            <div className={styles.cartPage}>
                <div className={styles.container}>
                    <div style={{ marginBottom: '24px' }}>
                        <div style={{ width: '150px', height: '24px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '4px' }}></div>
                    </div>
                    <div className={styles.cartGrid}>
                        <div className={styles.itemsColumn}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                <CardSkeletonHorizontal />
                                <CardSkeletonHorizontal />
                                <CardSkeletonHorizontal />
                            </div>
                        </div>
                        <aside className={styles.sidebar}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '24px' }}>
                                <div style={{ width: '100%', height: '24px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '4px' }}></div>
                                <div style={{ width: '100%', height: '1px', backgroundColor: 'rgba(255,255,255,0.1)' }}></div>
                                <div style={{ width: '70%', height: '24px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '4px' }}></div>
                                <div style={{ width: '100%', height: '48px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '8px', marginTop: '16px' }}></div>
                            </div>
                        </aside>
                    </div>
                </div>
            </div>
        );
    }

    /**
     * تفکیک آیتم‌ها به محصولات و دوره‌ها
     * این کار باعث می‌شود که بتوانیم هر دسته را جداگانه نمایش دهیم
     */
    /**
     * تفکیک آیتم‌ها به محصولات و دوره‌ها/فصل‌ها
     * این کار باعث می‌شود که بتوانیم هر دسته را جداگانه نمایش دهیم
     */
    const products = items.filter((item) => item.type === 'product');
    const coursesAndChapters = items.filter(
        (item) => item.type === 'course' || item.type === 'chapter'
    );

    const breadcrumbItems = [
        { label: 'خانه', href: '/' },
        { label: 'سبد خرید' }
    ];

    /**
     * Empty State - زمانی که سبد خرید خالی است
     */
    if (itemsCount === 0) {
        return (
            <div className={styles.cartPage}>
                <div className={styles.container}>
                    <Breadcrumb items={breadcrumbItems} />
                    {removalError && <p role="alert">{removalError}</p>}
                    <EmptyCartState
                        title="سبد خرید شما خالی است"
                        description="هنوز محصول یا دوره‌ای به سبد خرید خود اضافه نکرده‌اید."
                        buttonText="بازگشت به فروشگاه"
                        buttonHref="/products"
                    />
                </div>
            </div>
        );
    }

    /**
     * Main Cart View - زمانی که آیتمی در سبد وجود دارد
     * شامل لیست محصولات/دوره‌ها و Sidebar خلاصه سفارش
     */
    return (
        <div className={styles.cartPage}>
            <div className={styles.container}>
                {removalError && <p role="alert">{removalError}</p>}
                <Breadcrumb items={breadcrumbItems} />

                <div className={styles.cartGrid}>
                {/* ستون اصلی: لیست آیتم‌ها */}
                <div className={styles.itemsColumn}>

                    {/* بخش محصولات */}
                    {products.length > 0 && (
                        <div className={styles.section}>
                            <h2 className={styles.sectionTitle}>محصولات ({products.length})</h2>
                            <div className={styles.itemsList}>
                                {products.map((item) => (
                                    <div key={item.id} className={styles.cartItem}>
                                        {/* تصویر محصول - لینک به صفحه جزئیات */}
                                        <Link href={constructProductUrl(item)} className={styles.itemImage}>
                                            <Image
                                                src={item.image || '/images/forempties2.png'}
                                                alt={item.title || 'تصویر محصول'}
                                                fill
                                                sizes="(max-width: 768px) 100px, 120px"
                                                className={styles.image}
                                            />
                                        </Link>

                                        {/* اطلاعات محصول - لینک به صفحه جزئیات */}
                                        <Link href={constructProductUrl(item)} className={styles.itemInfo}>
                                            <h3 className={styles.itemTitle}>{item.title}</h3>
                                            <p className={styles.itemPrice}>
                                                {formatPrice(item.price)} تومان
                                            </p>
                                        </Link>

                                        {/* کنترلر تعداد */}
                                        <div className={styles.quantityController}>
                                            <button
                                                onClick={() => handleDecrement(item.id, item.quantity)}
                                                className={styles.quantityButton}
                                                aria-label="کاهش تعداد"
                                            >
                                                -
                                            </button>
                                            <span className={styles.quantityDisplay}>{item.quantity}</span>
                                            <button
                                                onClick={() => handleIncrement(item.id, item.quantity)}
                                                className={styles.quantityButton}
                                                disabled={typeof item.stock === 'number' && item.quantity >= item.stock}
                                                style={typeof item.stock === 'number' && item.quantity >= item.stock ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                                                aria-label="افزایش تعداد"
                                            >
                                                +
                                            </button>
                                        </div>

                                        {/* قیمت کل (قیمت × تعداد) */}
                                        <div className={styles.itemTotal}>
                                            {formatPrice(item.price * item.quantity)} تومان
                                        </div>

                                        {/* دکمه حذف */}
                                        <button
                                            onClick={() => handleRemove(item.id)}
                                            className={styles.removeButton}
                                            aria-label="حذف از سبد"
                                        >
                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <polyline points="3 6 5 6 21 6"></polyline>
                                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                                            </svg>
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* بخش دوره‌ها و فصل‌های آموزشی */}
                    {coursesAndChapters.length > 0 && (
                        <div className={styles.section}>
                            <h2 className={styles.sectionTitle}>
                                دوره‌ها و فصل‌های آموزشی ({coursesAndChapters.length})
                            </h2>
                            <div className={styles.itemsList}>
                                {coursesAndChapters.map((item) => {
                                    const coursePageSlug = item.slug ? item.slug.split('-chapter-')[0] : '';
                                    const itemHref = item.type === 'chapter' ? `/courses/${coursePageSlug}` : `/courses/${item.slug}`;

                                    return (
                                        <div key={item.id} className={styles.cartItem}>
                                            {/* تصویر دوره/فصل - لینک به صفحه جزئیات */}
                                            <Link href={itemHref} className={styles.itemImage}>
                                                <Image
                                                    src={item.image || '/images/forempties2.png'}
                                                    alt={item.title}
                                                    fill
                                                    sizes="(max-width: 768px) 100px, 120px"
                                                    className={styles.image}
                                                />
                                            </Link>

                                            {/* اطلاعات دوره/فصل - لینک به صفحه جزئیات */}
                                            <Link href={itemHref} className={styles.itemInfo}>
                                                <h3 className={styles.itemTitle}>{item.title}</h3>
                                                <p className={styles.itemPrice}>
                                                    {formatPrice(item.price)} تومان
                                                </p>
                                                <span className={styles.courseLabel}>
                                                    {item.type === 'chapter' ? 'فصل آموزشی' : (item.isChaptered ? 'دوره آموزشی (پکیج کامل)' : 'دوره آموزشی')}
                                                </span>
                                                {item.deductedAmount > 0 && (
                                                    <span style={{ fontSize: '0.8rem', color: '#38bdf8', marginTop: '3px', display: 'block' }}>
                                                        (کسر هزینه {formatPrice(item.deductedAmount)} تومان بابت فصل‌های قبلی)
                                                    </span>
                                                )}
                                            </Link>

                                            {/* فضای خالی به جای کنترلر تعداد */}
                                            <div className={styles.spacer}></div>

                                            {/* قیمت */}
                                            <div className={styles.itemTotal}>
                                                {formatPrice(item.price)} تومان
                                            </div>

                                            {/* دکمه حذف */}
                                            <button
                                                onClick={() => handleRemove(item.id)}
                                                className={styles.removeButton}
                                                aria-label="حذف از سبد"
                                            >
                                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                    <polyline points="3 6 5 6 21 6"></polyline>
                                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2 2v2"></path>
                                                </svg>
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                {/* Sidebar: تسویه سفارش */}
                <aside className={styles.sidebar}>
                    <div className={styles.summary}>
                        <div className={styles.summaryHeader}>
                            <h2 className={styles.summaryTitle}>تسویه سفارش</h2>
                            <span className={styles.summaryCount}>
                                {formatPrice(itemsCount)} {products.length > 0 && coursesAndChapters.length === 0 ? 'کالا' : coursesAndChapters.length > 0 && products.length === 0 ? 'دوره' : 'مورد'}
                            </span>
                        </div>

                        <div className={styles.summaryGroup}>
                            {/* جمع کل خرید */}
                            <div className={styles.summaryRow}>
                                <span>جمع جزء سبد خرید:</span>
                                <strong>{formatPrice(totalPrice)} تومان</strong>
                            </div>

                            {/* سود تخفیف خود محصولات در صورت وجود */}
                            {itemLevelDiscount > 0 && (
                                <div className={`${styles.summaryRow} ${styles.summaryRowDiscount}`}>
                                    <span>سود شما از خرید:</span>
                                    <strong>{formatPrice(itemLevelDiscount)} تومان</strong>
                                </div>
                            )}

                            {/* کسر هزینه فصول قبلی در صورت وجود */}
                            {deductedAmount > 0 && (
                                <div className={`${styles.summaryRow} ${styles.summaryRowDeducted}`}>
                                    <span>کسر پرداختی فصل‌های قبلی:</span>
                                    <strong>-{formatPrice(deductedAmount)} تومان</strong>
                                </div>
                            )}

                            {/* نمایش ردیف تخفیف کوپن در صورت اعمال */}
                            {couponDiscount > 0 && (
                                <div className={`${styles.summaryRow} ${styles.summaryRowDiscount}`}>
                                    <span>تخفیف کوپن ({appliedCoupon?.code}):</span>
                                    <strong>-{formatPrice(couponDiscount)} تومان</strong>
                                </div>
                            )}

                            {/* بخش کد تخفیف */}
                            <div className={styles.couponSection}>
                                <DiscountCouponInput />
                            </div>
                        </div>

                        <div className={styles.divider}></div>

                        {/* بخش جمع نهایی و اقدام پرداخت */}
                        <div className={styles.summaryGroup}>
                            {/* مجموع نهایی قابل پرداخت */}
                            <div className={styles.summaryTotal}>
                                <span>مبلغ قابل پرداخت:</span>
                                <strong style={{ color: '#ffd166', fontSize: '1.15rem' }}>
                                    {formatPrice(finalTotalPrice)} تومان
                                </strong>
                            </div>
                        </div>

                        {errorMessage && (
                            <div style={{
                                padding: '10px 14px',
                                backgroundColor: 'rgba(239, 68, 68, 0.15)',
                                border: '1px solid #ef4444',
                                borderRadius: '8px',
                                color: '#fca5a5',
                                fontSize: '0.85rem',
                                marginTop: '10px',
                                lineHeight: '1.5',
                                ...(errorMessage.includes('فیلترشکن') ? {
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '12px',
                                    textAlign: 'right',
                                } : {
                                    textAlign: 'center',
                                }),
                            }}>
                                {errorMessage.includes('فیلترشکن') ? (
                                    <>
                                        <span>فیلترشکن شما روشن است</span>
                                        <button
                                            type="button"
                                            onClick={handleRecheckVpn}
                                            disabled={isCheckingVpn}
                                            style={{
                                                padding: '4px 10px',
                                                fontSize: '0.8rem',
                                                backgroundColor: 'rgba(239, 68, 68, 0.25)',
                                                border: '1px solid #ef4444',
                                                borderRadius: '6px',
                                                color: '#fef2f2',
                                                cursor: isCheckingVpn ? 'wait' : 'pointer',
                                                whiteSpace: 'nowrap',
                                                opacity: isCheckingVpn ? 0.7 : 1,
                                                transition: 'opacity 0.2s',
                                                flexShrink: 0,
                                            }}
                                        >
                                            {isCheckingVpn ? 'در حال بررسی...' : 'بررسی مجدد'}
                                        </button>
                                    </>
                                ) : (
                                    errorMessage
                                )}
                            </div>
                        )}

                        {/* پیام هشدار خاموش بودن VPN برای پرداخت آنلاین */}
                        {!hasPhysicalProducts && finalTotalPrice > 0 && (
                            <div className={styles.vpnNotice}>
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                                    <line x1="12" y1="8" x2="12" y2="12" />
                                    <line x1="12" y1="16" x2="12.01" y2="16" />
                                </svg>
                                <span>
                                    <strong>توجه:</strong> پیش از اتصال به درگاه بانکی، لطفاً <strong>فیلترشکن (VPN)</strong> خود را خاموش کنید.
                                </span>
                            </div>
                        )}

                        {/* دکمه پرداخت یا ادامه تسویه حساب */}
                        <button
                            type="button"
                            onClick={handleProceed}
                            disabled={isProcessing}
                            className={styles.checkoutButton}
                        >
                            {isProcessing ? (
                                'در حال اتصال به درگاه پرداخت...'
                            ) : hasPhysicalProducts ? (
                                'ثبت آدرس و ادامه خرید '
                            ) : finalTotalPrice === 0 ? (
                                'ثبت‌نام و دسترسی رایگان '
                            ) : (
                                'پرداخت آنلاین شتاب '
                            )}
                        </button>

                        {/* پیام امنیت */}
                        <p className={styles.securityNote}>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                                <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                            </svg>
                            پرداخت امن و مطمئن
                        </p>
                    </div>
                </aside>
            </div>
            </div>
        </div>
    );
}
