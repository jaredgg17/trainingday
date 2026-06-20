import type { MetadataRoute } from 'next';

// Next sirve esto en /manifest.webmanifest y enlaza <link rel="manifest">.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Training Day',
    short_name: 'Training Day',
    description: 'Tu entrenador y nutricionista personal impulsado por IA',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#020617',
    theme_color: '#020617',
    lang: 'es',
    categories: ['health', 'fitness', 'lifestyle'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
