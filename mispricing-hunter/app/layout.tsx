import type { Metadata } from 'next';
import './globals.css';
import { getSiteUrl } from '@/lib/site';

const siteUrl = getSiteUrl();
const siteName = 'Misprice Hunter';
const description =
  'Detector de anuncios por debajo del precio de mercado en MercadoLibre, eBay y Wallapop. Alertas de Telegram y panel privado con P&L.';

// Metadatos globales del sitio público. /panel y /login se excluyen de la indexación
// en sus propias páginas y en app/robots.ts.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `${siteName} — gangas por debajo de la mediana`,
    template: `%s | ${siteName}`,
  },
  description,
  applicationName: siteName,
  keywords: [
    'gangas',
    'misprice',
    'detector de precios',
    'segunda mano',
    'MercadoLibre',
    'eBay',
    'Wallapop',
    'alertas Telegram',
  ],
  authors: [{ name: siteName }],
  creator: siteName,
  publisher: siteName,
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'es_ES',
    url: siteUrl,
    siteName,
    title: `${siteName} — gangas por debajo de la mediana`,
    description,
  },
  twitter: {
    card: 'summary_large_image',
    title: `${siteName} — gangas por debajo de la mediana`,
    description,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">{children}</body>
    </html>
  );
}
