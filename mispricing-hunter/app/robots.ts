import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/site';

// robots.txt: permite la landing pública y bloquea el panel, el login y la API.
export default function robots(): MetadataRoute.Robots {
  const base = getSiteUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/panel', '/login', '/api/'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
