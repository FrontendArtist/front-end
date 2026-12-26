<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

برای تسک و هات‌فیکس از [روند مشترک اجرا](../CLAUDE.md#روند-اجرای-تسک) پیروی کن. پلن تأییدشده را دوباره تأیید نگیر. تست و خودبازبینی با مجری است و تغییر حساس به [بازبینی مستقل](../ByeMoney/docs/prompts/code-review-prompt.md) نیاز دارد.

## Deployment review scope

- The user confirmed on 2026-10-13 that the production server does not currently use the Light (نور) feature. Exclude all Light-related behavior, routes, balances, top-ups, and callbacks from deployment bug reviews. Do not report them again as bugs unless the user explicitly brings Light back into scope.
- Persian/Arabic OTP digits being removed by the input handler is a known deferred bug. Track it as HF12 in `../ByeMoney/HOTFIXES.md`; do not fix it or present it as a newly discovered deployment blocker unless the user requests reconsideration.

## صفحهٔ سفارش‌های ادمین

«صفحهٔ سفارش‌ها» یعنی سفارش‌های بای‌مانی در `/admin/orders` (کشوی `OrderDrawer`). سفارش‌های قدیمی استرپی فقط در `/admin/orders/legacy` هستند. در تب اقلام و ارسال، دکمهٔ «ارسال به پستکس»، فرم کد رهگیری و وضعیت مرسوله هر کدام یک‌بار برای کل سفارش‌اند، نه برای هر قلم. روش جمع‌آوری روی فرم نیست؛ از تنظیم سراسری استرپی خوانده می‌شود. پنل `ByeMoneyOrderPanel` روی هیچ صفحه‌ای سوار نیست.

## اسناد مشترک

راهنمای ساخت صفحات ادمین، کیت مشترک و قوانین استایلینگ (توکن‌ها، تایپوگرافی، ریسپانسیو و `lint:admin-ui`) در `docs/ADMIN_UI_GUIDE.md` است — پیش از ساخت یا ویرایش هر صفحه یا کامپوننت پنل ادمین حتماً آن را بخوانید. راهنمای فنی فرانت‌اند، ساختار پوشه‌ها و فایل‌های استایل عمومی (`variables.css`، `light-theme.css`، `main.scss`) در `docs/Technical-Guide.md` و راهنمای مشترک در `../ByeMoney/docs/README.md` است. کارهای باز اتصال فقط در `../ByeMoney/TASKS.md` و باگ‌های سایت فعلی فقط در `../ByeMoney/HOTFIXES.md` ثبت شوند. سند تسک مستقل برای شاخه نسازید. پس از اتمام، ردیف انجام‌شده حذف و فقط خلاصهٔ شاهد آزمون و پذیرشِ باقی‌مانده حفظ شود؛ پرامپت‌ها و شرح اجرای قدیمی بازتولید نشوند.
