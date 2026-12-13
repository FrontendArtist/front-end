// Deploy hold for the public site. Read at request time so a process restart
// picks up MAINTENANCE_MODE without baking the flag into the client bundle.
// The bank return path stays open: Shaparak POSTs the shopper back to
// /api/payment/verify, and that callback must still be recorded.

const BANK_RETURN_PATH = '/api/payment/verify';

export function isMaintenanceModeEnabled(env = process.env) {
  const raw = env && env.MAINTENANCE_MODE;
  if (typeof raw !== 'string') return false;
  const value = raw.trim().toLowerCase();
  return value === 'true' || value === '1' || value === 'yes';
}

export function normalizePathname(pathname) {
  if (!pathname) return '/';
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1);
  return pathname;
}

export function shouldHoldForMaintenance(pathname) {
  return normalizePathname(pathname) !== BANK_RETURN_PATH;
}

export function maintenanceHoldResponse(pathname, env = process.env) {
  if (!isMaintenanceModeEnabled(env) || !shouldHoldForMaintenance(pathname)) return null;
  return {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, private',
      'Retry-After': '30',
      'X-Robots-Tag': 'noindex, nofollow',
    },
    html: renderMaintenancePage(),
  };
}

export function renderMaintenancePage() {
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <meta http-equiv="refresh" content="30">
  <title>در حال به‌روزرسانی | طرح الهی</title>
  <link rel="icon" href="/favicon.ico">
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 32px 20px;
      background:
        radial-gradient(ellipse at 50% 0%, rgba(246, 217, 130, 0.14), transparent 55%),
        #061818;
      color: #fffaea;
      font-family: Tahoma, "Segoe UI", sans-serif;
    }
    main {
      width: min(440px, 100%);
      text-align: center;
    }
    .mark {
      width: 148px;
      height: 148px;
      margin: 0 auto 28px;
      border-radius: 50%;
      padding: 6px;
      background: conic-gradient(from 200deg, rgba(246, 217, 130, 0.15), #f6d982, rgba(246, 217, 130, 0.15));
      animation: spin 2.8s linear infinite;
    }
    .mark img {
      width: 100%;
      height: 100%;
      display: block;
      border-radius: 50%;
      object-fit: cover;
      animation: spin 2.8s linear infinite reverse;
    }
    h1 {
      font-size: 28px;
      font-weight: 700;
      color: #f6d982;
      line-height: 1.5;
    }
    p {
      margin-top: 14px;
      font-size: 16px;
      line-height: 1.9;
      color: rgba(255, 250, 234, 0.82);
    }
    .note {
      margin-top: 22px;
      font-size: 13px;
      color: rgba(246, 217, 130, 0.75);
    }
    @keyframes spin { to { transform: rotate(1turn); } }
    @media (prefers-reduced-motion: reduce) {
      .mark, .mark img { animation: none; }
    }
  </style>
</head>
<body>
  <main>
    <div class="mark">
      <img src="/images/SITELOGO.png" alt="طرح الهی" width="136" height="136">
    </div>
    <h1>در حال به‌روزرسانی</h1>
    <p>سایت طرح الهی چند دقیقه در دسترس نیست تا نسخهٔ تازه آماده شود. کمی بعد دوباره می‌توانید ادامه دهید.</p>
    <p class="note">این صفحه خودش تازه می‌شود.</p>
  </main>
</body>
</html>`;
}
