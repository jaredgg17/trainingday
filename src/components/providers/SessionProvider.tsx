'use client';

import { SessionProvider } from 'next-auth/react';
import { MotionConfig } from 'framer-motion';
import { ReactNode } from 'react';

export default function AuthSessionProvider({ children }: { children: ReactNode }) {
  // reducedMotion="user" → Framer Motion respeta prefers-reduced-motion del SO
  // en toda la app (anula animaciones de transform/layout para esos usuarios).
  return (
    <SessionProvider>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </SessionProvider>
  );
}
