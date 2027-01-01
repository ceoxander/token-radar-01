// URL pública del sitio para metadatos, robots y sitemap.
// Usa APP_URL o NEXT_PUBLIC_APP_URL y cae a localhost si no están definidas.

export function getSiteUrl(): string {
  const raw =
    (process.env.NEXT_PUBLIC_APP_URL ?? '').trim() ||
    (process.env.APP_URL ?? '').trim() ||
    'http://localhost:3000';
  try {
    const url = new URL(raw);
    // Sin barra final para concatenar rutas de forma consistente.
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return 'http://localhost:3000';
  }
}
