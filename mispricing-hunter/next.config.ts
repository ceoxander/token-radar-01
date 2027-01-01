import type { NextConfig } from 'next';

// Cheerio se queda fuera del bundle del servidor para evitar problemas con sus dependencias internas.
const nextConfig: NextConfig = {
  serverExternalPackages: ['cheerio'],
  poweredByHeader: false,
  // Fija la raíz del proyecto a esta carpeta aunque el repo padre tenga otro package-lock.
  outputFileTracingRoot: process.cwd(),
  // Incluye el YAML de verticales en el trazado de archivos de las funciones de Vercel.
  outputFileTracingIncludes: {
    '/**': ['./config/**'],
  },
};

export default nextConfig;
