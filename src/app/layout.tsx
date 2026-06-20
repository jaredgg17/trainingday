import type { Metadata, Viewport } from 'next';
import { Geist } from 'next/font/google';
import './globals.css';
import AuthSessionProvider from '@/components/providers/SessionProvider';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Training Day',
  description: 'Tu entrenador y nutricionista personal impulsado por IA',
  applicationName: 'Training Day',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Training Day',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: '/icon-192.png',
    apple: '/apple-touch-icon.png',
  },
};

// viewport-fit=cover habilita env(safe-area-inset-*) para respetar el notch y
// la barra de inicio. Bloqueamos el zoom por gesto para que la app se sienta
// como una app nativa (sin saltos de escala al enfocar inputs).
export const viewport: Viewport = {
  themeColor: '#020617',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-[100dvh] flex flex-col bg-slate-950 text-white antialiased">
        <ServiceWorkerRegister />
        <AuthSessionProvider>{children}</AuthSessionProvider>
      </body>
    </html>
  );
}
