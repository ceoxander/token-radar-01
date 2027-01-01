import type { NextConfig } from 'next';

// Cheerio se queda fuera del bundle del servidor para evitar problemas con sus dependencias internas.
const nextConfig: NextConfig = {
  serverExternalPackages: ['cheerio'],
  poweredByHeader: false,
  // Fija la raíz del proyecto a esta carpeta aunque el repo padre tenga otro package-lock.
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
