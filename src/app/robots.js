import { SITE_URL } from '@/lib/constants';

export default function robots() {
  if (process.env.DISABLE_INDEXING === 'true') {
    return {
      rules: {
        userAgent: '*',
        disallow: '/',
      },
    };
  }

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin/', '/profile/', '/checkout/', '/payment/', '/mentor/', '/cart/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
