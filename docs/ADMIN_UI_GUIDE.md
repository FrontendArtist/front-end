# راهنمای ساخت صفحات جدید پنل ادمین (`ADMIN_UI_GUIDE`)

> هر زمان صفحه یا کامپوننت جدیدی در `src/app/admin/**` یا `src/components/admin/**` می‌سازید، دقیقاً از این ساختار و کیت مشترک استفاده کنید. در پایان کار حتماً `npm run lint:admin-ui` را اجرا کنید؛ خروجی باید **۰ خطا** باشد.

---

## ۱. ساختار استاندارد یک صفحه

- **صفحهٔ سروری** (`src/app/admin/<route>/page.jsx`) فقط داده را می‌گیرد و رندر را به `<AdminPage>` و کامپوننت کلاینت می‌سپارد؛ هیچ `style={{}}` یا `<h1>` خامی داخل `page.jsx` ننویسید.
- برای صفحات لیستی از `variant="list"` (تمام‌عرض) و برای صفحات فرم/تنظیمات از `variant="form"` (وسط‌چین با `max-width: 880px`) استفاده کنید.
- **قانون طلایی `h1`:** هر صفحه فقط **یک** `<h1>` دارد که فقط از طریق `<AdminPageHeader>` رندر می‌شود (تیتر کارت‌ها `<h3>` و تیتر مودال/دراور `<h2>` است).

```jsx
import { Package, Plus } from 'lucide-react';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export default async function ExampleAdminPage() {
    // ... fetch data
    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={Package}
                title="عنوان صفحه"
                subtitle="توضیح کوتاه صفحه (اختیاری)"
                count="۱۲ مورد"
                backHref="/admin" // اختیاری (مخصوص صفحات فرم/جزئیات)
                actions={
                    <AdminButton variant="primary" href="/admin/example/new" icon={Plus}>
                        مورد جدید
                    </AdminButton>
                }
            />

            {error ? (
                <AdminErrorState message="خطا در دریافت اطلاعات." />
            ) : (
                <ExampleTable initialItems={items} />
            )}
        </AdminPage>
    );
}
```

---

## ۲. کیت مشترک (`src/components/admin/Shared/`)

همیشه قبل از نوشتن استایل یا کامپوننت جدید، از این موارد استفاده کنید:

| کامپوننت | کاربرد و نکات کلیدی |
|---|---|
| `AdminPage` | ریشهٔ صفحه (`variant="list"` یا `"form"`). فاصلهٔ بیرونی توسط `layout` داده می‌شود؛ padding اضافه ندهید. |
| `AdminPageHeader` | هدر واحد با باکس آیکون ۴۰×۴۰، `h1` طلایی، `subtitle`، شمارندهٔ `count`، دکمهٔ `backHref` و `actions`. |
| `AdminButton` | واریانت‌ها: `primary` (طلایی ساده برای ایجاد/ذخیره/ثبت)، `success` (سبز فقط برای تأیید/پرداخت/تسویه)، `secondary` / `ghost`، `danger`، `icon`. سایز: `md` یا `sm` (برای دکمه‌های داخل ردیف جدول از `size="sm"` استفاده کنید). از `loading` و `icon` پشتیبانی می‌کند. |
| `AdminToolbar` | نوار ابزار بالای جدول (`justify-content: space-between` در RTL). **ترتیب ثابت:** در سمت راست `<AdminTabs>` (یا شمارنده/فیلتر)، و **همیشه در سمت چپ** `<AdminSearch>`. |
| `AdminTabs` / `AdminFilterChips` | فیلترهای وضعیت و نقش به‌جای `<select>` یا دکمه‌های پراکنده با `<AdminTabs>` ساخته می‌شوند (`{ id, label, count, hot }`). |
| `AdminSearch` | اینپوت جستجوی یکپارچه با آیکون ذره‌بین و دکمهٔ پاک‌کردن (`value`, `onChange`, `onClear`, `onSubmit`). |
| `AdminTableContainer` و `AdminTable` | جدول ردیف‌کارتی استاندارد. **هشدار:** روی `<td>` مستقیم `display: flex` نگذارید (ارتفاع سلول را خراب می‌کند)؛ برای چیدمان فلکس داخل سلول، از یک `<div className={...}>` درون `<td>` استفاده کنید. |
| `AdminLazyLoad` + `useAdminLazyLoad` | لود تدریجی و دکمهٔ «نمایش بیشتر» پایین جداول. |
| `AdminCard` | کارت/سکشن فرم و پنل (`title`, `subtitle`, `icon`, `actions`) بدون گرادیان و سایهٔ سنگین. |
| `AdminField`, `AdminInput`, `AdminTextarea` | لیبل + کنترل فرم + خطا/راهنما با استایل یکسان (`40px` ارتفاع، فوکوس طلایی). |
| `AdminSelect` | دراپ‌داون استاندارد؛ از `<select>` خام استفاده نکنید. |
| `AdminBadge` | نشانگر وضعیت/نقش (`success`, `error`, `warning`, `info`, `default`). |
| `AdminModal` و `AdminConfirmDialog` | مودال استاندارد (`size="sm"\|"md"\|"lg"`) و دیالوگ تأیید. استفاده از `alert()` و `window.confirm()` ممنوع است. |
| `useAdminToast` و `AdminToastViewport` | اعلان‌های toast؛ از آرایه/آیکون ایموجی برای toast خودداری کنید. |
| `AdminErrorState`, `AdminEmptyState`, `AdminSkeleton` | حالت‌های خطا، خالی بودن و اسکلت بارگذاری. |

---

## ۳. قوانین ظاهری و CSS/SCSS (چک خودکار با `lint:admin-ui`)

در تمام فایل‌های `.module.scss` ابتدا میکسین را ایمپورت کنید:
```scss
@use '@/styles/base/mixins' as *;
```

1. **رنگ ثابت ممنوع:** هیچ کد hex (`#...`) یا `rgb()`/`rgba()` در SCSS ننویسید. فقط از متغیرهای `--admin-*`، `--color-*` (در `src/styles/variables.css`) و تابع `fade(var(--color-...), 15%)` استفاده کنید:
   - سطح‌ها: `--admin-surface`، `--admin-surface-hover`، `--admin-surface-subtle`
   - خطوط و بوردرها: `--admin-line`، `--admin-line-strong`
   - رنگ‌ها: `--color-text-primary` (طلایی تیتر)، `--admin-accent` (طلایی اکشن)، `--color-card-text` (متن اصلی)، `--admin-muted` (متن کم‌رنگ)، `--color-success`، `--color-error`، `--color-warning-amber`، `--color-blue-alt`
   - گردی گوشه‌ها: `--admin-radius-sm` (8px)، `--admin-radius` (12px)، `--admin-radius-lg` (16px)، `--admin-radius-pill` (999px)
2. **تایپوگرافی یکسان:**
   - `font-size` فقط از توکن‌ها: `var(--font-xs)` (12px)، `var(--font-sm)` (14px)، `var(--font-md)` (16px)، `var(--font-lg)` (18px)، `var(--font-xl)` (24px)، `var(--font-2xl)`، `var(--font-3xl)`، `var(--font-4xl)` یا `inherit`. مقدار `px`/`rem` مستقیم ممنوع است.
   - `font-weight` فقط: `var(--font-weight-regular)`، `var(--font-weight-medium)`، `var(--font-weight-bold)` یا `inherit`. مقادیر `400`/`500`/`600`/`700`/`bold`/`normal` ممنوع است.
   - اعداد و تاریخ‌ها در جدول/آمار `font-variant-numeric: tabular-nums;` داشته باشند.
3. **واکنش‌گرایی (Responsive):**
   - `@media (max-width: ...)` یا `@media (min-width: ...)` دستی ممنوع است؛ فقط `@include respond(sm|md|lg|xl|2xl)` (`sm=440px`, `md=768px`, `lg=1024px`, `xl=1280px`, `2xl=1440px`). فقط `@media (prefers-reduced-motion: reduce)` آزاد است.
4. **آیکون‌ها و ایموجی:**
   - استفاده از ایموجی‌های یونیکد (➕ ⚠️ 📦 ✅ ✕ ...) در JSX ممنوع است؛ فقط از `lucide-react` استفاده کنید (آیکون هدر `size={20}`، سرچ/مودال `size={18}`، دکمه‌ها `size={16}`).
5. **متغیرهای پویا:**
   - هر `var(--...)` باید در `variables.css` یا `light-theme.css` تعریف شده باشد (مگر متغیرهای داینامیک مجاز مثل `--tone`، `--card-accent`، `--dot-color`، `--bar-pct`).
6. **جلوگیری از بیرون‌زدگی باکس و تایتل‌های بلند:**
   - در ستون‌های CSS Grid و فرزندان Flex که داخلشان متن کوتاه‌شده (`text-overflow: ellipsis` یا `white-space: nowrap`) قرار می‌گیرد، حتماً `min-width: 0; overflow: hidden;` بگذارید تا تایتل طولانی عرض ستون را نشکند.

---

## ۴. چک‌لیست قبل از تحویل صفحهٔ جدید

1. اجرای لینتر اختصاصی ادمین:
   ```bash
   npm run lint:admin-ui
   ```
2. اجرای تست‌های مرتبط:
   ```bash
   npx jest --watchAll=false src/components/admin/<FeatureName>
   ```
3. اطمینان از بیلد موفق:
   ```bash
   npm run build
   ```

---

## ۵. پرامپت آماده برای AI هنگام ساخت صفحهٔ جدید ادمین

```text
فایل docs/ADMIN_UI_GUIDE.md را کامل بخوان و دقیقاً بر اساس ساختار، کامپوننت‌های Shared،
توکن‌های CSS و قوانین ظاهری آن صفحه جدید ادمین «<نام صفحه و مسیر>» را بساز.
از هیچ رنگ ثابت، سایز فونت/وزن خام، ایموجی، @media دستی، style={{}} داخل page.jsx
یا alert/confirm استفاده نکن. بعد از اتمام، npm run lint:admin-ui و npm run build را
اجرا کن و مطمئن شو هر دو با ۰ خطا تمام می‌شوند.
```
