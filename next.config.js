// path: front-end/next.config.js
const { buildContentSecurityPolicy } = require('./src/config/contentSecurityPolicy');

const isDev = process.env.NODE_ENV !== 'production';

const devRemotePatterns = [
  {
    protocol: 'http',
    hostname: 'localhost',
    port: '1337',
    pathname: '/**',
  },
  {
    protocol: 'http',
    hostname: 'localhost',
    pathname: '/**',
  },
  {
    protocol: 'http',
    hostname: '127.0.0.1',
    port: '1337',
    pathname: '/**',
  },
  {
    protocol: 'http',
    hostname: '127.0.0.1',
    pathname: '/**',
  },
  {
    protocol: 'https',
    hostname: 'picsum.photos',
    pathname: '/**',
  },
];

/** @type {import('next').NextConfig} */

// سوییچ بهینه‌سازی تصویر در سرور (sharp):
// false => غیرفعال (کاهش چشمگیر مصرف رم در سرور؛ تصاویر مستقیم لود می‌شوند)
// true  => فعال در production (بهینه‌سازی و تغییر سایز خودکار با Next.js Image)
const ENABLE_IMAGE_OPTIMIZATION = false;

const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // محدودکردن کش داخل رم Node.js به ۱۰ مگابایت (بقیه کش‌ها روی دیسک .next/cache می‌مانند)
  cacheMaxMemorySize: 10 * 1024 * 1024,
  allowedDevOrigins: ['192.168.1.101', 'localhost', '127.0.0.1'],
  images: {
    unoptimized: !ENABLE_IMAGE_OPTIMIZATION || isDev,
    remotePatterns: [
      ...(isDev ? devRemotePatterns : []),
      {
        protocol: 'https',
        hostname: 'dl.tarhelahi.ir',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'api.tarhelahi.ir',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.tarhelahi.ir',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.liara.site',
        pathname: '/**',
      },
    ],
  },
  // CSP ایستا (BND-08) + هدرهای امنیتی پایه (M17).
  async headers() {
    const headerName = process.env.CSP_REPORT_ONLY === 'true'
      ? 'Content-Security-Policy-Report-Only'
      : 'Content-Security-Policy';
    const securityHeaders = [
      { key: headerName, value: buildContentSecurityPolicy(process.env) },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]),
      ...(process.env.DISABLE_INDEXING === 'true' ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []),
    ];
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/about-us',
        destination: '/about',
        permanent: true,
      },
    ];
  },
};

module.exports = nextConfig;