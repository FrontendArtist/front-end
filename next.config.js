// path: front-end/next.config.js
const { buildContentSecurityPolicy } = require('./src/config/contentSecurityPolicy');

/** @type {import('next').NextConfig} */

// سوییچ بهینه‌سازی تصویر در سرور (sharp):
// false => غیرفعال (کاهش چشمگیر مصرف رم در سرور؛ تصاویر مستقیم لود می‌شوند)
// true  => فعال در production (بهینه‌سازی و تغییر سایز خودکار با Next.js Image)
const ENABLE_IMAGE_OPTIMIZATION = false;

const nextConfig = {
  output: 'standalone',
  // محدودکردن کش داخل رم Node.js به ۱۰ مگابایت (بقیه کش‌ها روی دیسک .next/cache می‌مانند)
  cacheMaxMemorySize: 10 * 1024 * 1024,
  allowedDevOrigins: ['192.168.1.101', 'localhost', '127.0.0.1'],
  images: {
    unoptimized: !ENABLE_IMAGE_OPTIMIZATION || process.env.NODE_ENV === 'development',
    remotePatterns: [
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
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        pathname: '/**',
      },
    ],
  },
  // CSP ایستا (BND-08). در staging با CSP_REPORT_ONLY=true فقط گزارش می‌شود تا نقض‌ها پیش از اجبار پیدا شوند.
  async headers() {
    const headerName = process.env.CSP_REPORT_ONLY === 'true'
      ? 'Content-Security-Policy-Report-Only'
      : 'Content-Security-Policy';
    return [
      {
        source: '/:path*',
        headers: [{ key: headerName, value: buildContentSecurityPolicy(process.env) }],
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