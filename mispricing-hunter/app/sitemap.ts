import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/site';

// Sitemap público: solo la landing. /panel y /login quedan excluidos.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = getSiteUrl();
  return [
    {
      url: `${base}/`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
  ];
}
