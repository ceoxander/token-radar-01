import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Misprice Hunter',
  description: 'Panel privado de gangas detectadas por debajo de la mediana de mercado.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">{children}</body>
    </html>
  );
}
