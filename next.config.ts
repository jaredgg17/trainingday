import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

// Content-Security-Policy. Next.js (App Router) inyecta scripts/estilos en línea
// sin nonce, por eso se permite 'unsafe-inline'. En desarrollo Turbopack/HMR
// necesitan 'unsafe-eval' y websockets; en producción se omiten.
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
  "frame-src 'self'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), microphone=(), geolocation=(), interest-cohort=(), browsing-topics=()',
  },
];

const nextConfig: NextConfig = {
  // Salida autocontenida para la imagen de producción de Docker (server.js + deps mínimas).
  output: 'standalone',
  // Los Server Actions limitan el body a 1 MB por defecto. El avatar se envía como
  // data URL base64 (~1.37× el archivo), así que una foto de 2 MB pesa ~2.7 MB.
  // Subimos el límite a 3 MB para dar margen a ese overhead.
  experimental: {
    serverActions: {
      bodySizeLimit: '3mb',
    },
  },
  images: {
    // next/image sirve AVIF/WebP automáticamente a los navegadores compatibles.
    formats: ['image/avif', 'image/webp'],
    // Avatares de Google OAuth (lh3..lh6.googleusercontent.com). Sin esto,
    // next/image rechaza el host con "hostname is not configured".
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
        pathname: '/**',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
