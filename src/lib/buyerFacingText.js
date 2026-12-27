/**
 * متن خطای ارسال را برای خریدار کوتاه می‌کند.
 * برچسب قاعده جدا عوض می‌شود تا «برآورد شرکت پستی» ساخته نشود.
 * جزئیات تنظیم فروشگاه (نرخ، جعبه، وزن، کلید) به خریدار نشان داده نمی‌شود.
 */
const RULE_LABEL = /برآورد[\s\u200c]*پستکس/g;
const CARRIER_BRAND = /پستکس|postex/gi;

const SHIPPING_UNAVAILABLE = 'محاسبهٔ هزینهٔ ارسال این سبد ممکن نیست. لطفاً کمی بعد دوباره تلاش کنید.';

const REASON_MESSAGES = {
    INVALID_ADDRESS: 'آدرس ارسال کامل نیست. لطفاً آدرس را بررسی کنید.',
    CITY_NOT_FOUND: 'شهر این آدرس برای ارسال پیدا نشد. لطفاً آدرس دیگری انتخاب کنید.',
    VALUE_EXCEEDS_CARRIER_CAP: 'مبلغ کالاهای این سبد از سقف مجاز ارسال بیشتر است. تعداد یا اقلام را کم کنید.',
    MULTIPLE_ORIGINS: 'این کالاها را نمی‌توان در یک سفارش با هم فرستاد. یکی را حذف کنید و جداگانه بخرید.',
    SHIPPING_CONFIG_ERROR: SHIPPING_UNAVAILABLE,
    CARRIER_UNAVAILABLE: SHIPPING_UNAVAILABLE,
    SHIPPING_DESTINATION_REQUIRED: 'آدرس ارسال کامل نیست. لطفاً آدرس را بررسی کنید.',
    SHIPPING_FALLBACK_UNAVAILABLE: SHIPPING_UNAVAILABLE,
    SHIPPING_ORIGIN_SETTING_INVALID: SHIPPING_UNAVAILABLE,
    SHIPPING_ORIGIN_SETTING_MISSING: SHIPPING_UNAVAILABLE,
    POSTEX_QUOTE_INVALID_INPUT: SHIPPING_UNAVAILABLE,
    POSTEX_QUOTE_BUSINESS_REJECTED: 'ارسال این سبد به آدرس انتخابی ممکن نیست. لطفاً آدرس و اقلام را بررسی کنید.',
    CART_STALE_QUOTE: 'قیمت، تخفیف یا هزینه ارسال تغییر کرده است. مبلغ جدید را بررسی و دوباره تأیید کنید.',
};

const BUYER_ACTIONS = [
    {
        test: /^آدرس ارسال معتبر نیست\.?$/,
        message: 'آدرس ارسال کامل نیست. لطفاً آدرس را بررسی کنید.',
    },
    {
        test: /^ارزش ریالی کالا از سقف .+ بیشتر است\.?$/,
        message: 'مبلغ کالاهای این سبد از سقف مجاز ارسال بیشتر است. تعداد یا اقلام را کم کنید.',
    },
    {
        test: /^شهر گیرنده در جدول محل یافت نشد\.?$/,
        message: 'شهر این آدرس برای ارسال پیدا نشد. لطفاً آدرس دیگری انتخاب کنید.',
    },
    {
        test: /^اقلام فیزیکی سبد باید از یک مبدأ ارسال باشند\.?$/,
        message: 'این کالاها را نمی‌توان در یک سفارش با هم فرستاد. یکی را حذف کنید و جداگانه بخرید.',
    },
];

/** علت این جمله‌ها تنظیم کاتالوگ یا فروشگاه است، نه کاری که خریدار بتواند انجام دهد. */
const OPERATOR_SHIPPING = [
    /^آستانهٔ ارسال رایگان معتبر نیست\.?$/,
    /^نرخ تبدیل ریال به نور برای ارسال معتبر نیست\.?$/,
    /^نرخ ریال به نور برای ارسال تنظیم نشده است\.?$/,
    /^هزینهٔ بسته‌بندی معتبر نیست\.?$/,
    /^ارزش ریالی قلم برای برآورد .+ معتبر نیست\.?$/,
    /^خرید کالای فیزیکی تا تنظیم مبلغ ارسال فعال نیست\.?$/,
    /^مبلغ ارسال معتبر نیست\.?$/,
    /^وزن .+ برای ارسال ثبت نشده است\.?$/,
    /^جعبهٔ .+ تعیین نشده\.?$/,
    /^جعبهٔ .+ برای ارسال تعیین نشده است\.?$/,
    /^مبلغ برآورد ارسال معتبر نیست\.?$/,
    /^مبدأ ارسال برای برآورد .+ معتبر نیست\.?$/,
    /^مبدأ ارسال کالای فیزیکی (تعیین نشده|ناقص) است\.?$/,
    /^برآورد هزینهٔ ارسال از .+ ممکن نیست/,
];

export function buyerFacingText(value, reason = undefined) {
    const isPayload = value && typeof value === 'object';
    const rawMessage = isPayload ? value.message : value;
    const resolvedReason = typeof reason === 'string' && reason.trim()
        ? reason.trim()
        : (isPayload && typeof value.reason === 'string' && value.reason.trim() ? value.reason.trim() : null);

    if (resolvedReason && Object.prototype.hasOwnProperty.call(REASON_MESSAGES, resolvedReason)) {
        return REASON_MESSAGES[resolvedReason];
    }

    if (typeof rawMessage !== 'string' || rawMessage.length === 0) return rawMessage;
    const text = rawMessage.replace(RULE_LABEL, 'برآورد هزینه ارسال').replace(CARRIER_BRAND, 'شرکت پستی');
    for (const rule of BUYER_ACTIONS) {
        if (rule.test.test(text)) return rule.message;
    }
    if (OPERATOR_SHIPPING.some((pattern) => pattern.test(text))) return SHIPPING_UNAVAILABLE;
    return text;
}
