import { buyerFacingText } from '../buyerFacingText';

test('برچسب برآورد حامل برای خریدار برآورد هزینه ارسال است', () => {
    expect(buyerFacingText('برآورد پستکس')).toBe('برآورد هزینه ارسال');
});

test('جزئیات تنظیم ارسال و پاسخ حامل به خریدار نشان داده نمی‌شود', () => {
    const hidden = 'محاسبهٔ هزینهٔ ارسال این سبد ممکن نیست. لطفاً کمی بعد دوباره تلاش کنید.';
    expect(buyerFacingText('برآورد هزینهٔ ارسال از پستکس ممکن نیست. Postex رد کرد.')).toBe(hidden);
    expect(buyerFacingText('برآورد هزینهٔ ارسال از پستکس ممکن نیست؛ کلید دسترسی تنظیم نشده است.')).toBe(hidden);
    expect(buyerFacingText('خرید کالای فیزیکی تا تنظیم مبلغ ارسال فعال نیست.')).toBe(hidden);
    expect(buyerFacingText('نرخ ریال به نور برای ارسال تنظیم نشده است.')).toBe(hidden);
    expect(buyerFacingText('جعبهٔ «شمش» برای ارسال تعیین نشده است.')).toBe(hidden);
    expect(buyerFacingText('وزن «شمش» برای ارسال ثبت نشده است.')).toBe(hidden);
    expect(hidden).not.toMatch(/پستکس|کلید دسترسی|جعبه|نرخ ریال/);
});

test('خطایی که خریدار می‌تواند رفع کند کوتاه و بدون اصطلاح داخلی می‌ماند', () => {
    expect(buyerFacingText('آدرس ارسال معتبر نیست.')).toBe('آدرس ارسال کامل نیست. لطفاً آدرس را بررسی کنید.');
    expect(buyerFacingText('شهر گیرنده در جدول محل یافت نشد.')).toBe(
        'شهر این آدرس برای ارسال پیدا نشد. لطفاً آدرس دیگری انتخاب کنید.',
    );
    expect(buyerFacingText('ارزش ریالی کالا از سقف شرکت پست (۵ میلیارد ریال) بیشتر است.')).toBe(
        'مبلغ کالاهای این سبد از سقف مجاز ارسال بیشتر است. تعداد یا اقلام را کم کنید.',
    );
    expect(buyerFacingText('اقلام فیزیکی سبد باید از یک مبدأ ارسال باشند.')).toBe(
        'این کالاها را نمی‌توان در یک سفارش با هم فرستاد. یکی را حذف کنید و جداگانه بخرید.',
    );
});

test('متن بدون نام حامل و مقدار غیرمتنی دست نمی‌خورد', () => {
    expect(buyerFacingText('ارسال ثابت داخلی')).toBe('ارسال ثابت داخلی');
    expect(buyerFacingText('ارسال رایگان')).toBe('ارسال رایگان');
    expect(buyerFacingText(null)).toBeNull();
});

test('کدهای ساختاریافته reason بدون وابستگی به متن فارسی نگاشت می‌شوند', () => {
    const unavailable = 'محاسبهٔ هزینهٔ ارسال این سبد ممکن نیست. لطفاً کمی بعد دوباره تلاش کنید.';
    expect(buyerFacingText('arbitrary raw message', 'INVALID_ADDRESS')).toBe('آدرس ارسال کامل نیست. لطفاً آدرس را بررسی کنید.');
    expect(buyerFacingText('arbitrary raw message', 'CITY_NOT_FOUND')).toBe('شهر این آدرس برای ارسال پیدا نشد. لطفاً آدرس دیگری انتخاب کنید.');
    expect(buyerFacingText('arbitrary raw message', 'VALUE_EXCEEDS_CARRIER_CAP')).toBe('مبلغ کالاهای این سبد از سقف مجاز ارسال بیشتر است. تعداد یا اقلام را کم کنید.');
    expect(buyerFacingText('arbitrary raw message', 'MULTIPLE_ORIGINS')).toBe('این کالاها را نمی‌توان در یک سفارش با هم فرستاد. یکی را حذف کنید و جداگانه بخرید.');
    expect(buyerFacingText('arbitrary raw message', 'SHIPPING_CONFIG_ERROR')).toBe(unavailable);
    expect(buyerFacingText('arbitrary raw message', 'CARRIER_UNAVAILABLE')).toBe(unavailable);

    // پشتیبانی از شیء { message, reason }
    expect(buyerFacingText({ message: 'raw strapi text', reason: 'CITY_NOT_FOUND' })).toBe(
        'شهر این آدرس برای ارسال پیدا نشد. لطفاً آدرس دیگری انتخاب کنید.',
    );
    expect(buyerFacingText(null, 'INVALID_ADDRESS')).toBe('آدرس ارسال کامل نیست. لطفاً آدرس را بررسی کنید.');
});

test('reason ناشناخته به پاک‌سازی متنی بازمی‌گردد', () => {
    expect(buyerFacingText('برآورد هزینهٔ ارسال از پستکس ممکن نیست.', 'UNKNOWN_REASON')).toBe(
        'محاسبهٔ هزینهٔ ارسال این سبد ممکن نیست. لطفاً کمی بعد دوباره تلاش کنید.',
    );
    expect(buyerFacingText({ message: 'ارسال رایگان', reason: 'OTHER' })).toBe('ارسال رایگان');
});
