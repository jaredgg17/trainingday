import Link from 'next/link';
import { CheckCircle2, XCircle } from 'lucide-react';
import pool, { withTransaction } from '@/lib/db';
import { logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

async function verifyToken(token: string): Promise<boolean> {
  try {
    const res = await pool.query<{ user_id: string; expires_at: string }>(
      'SELECT user_id, expires_at FROM email_verification_tokens WHERE token = $1',
      [token]
    );
    const row = res.rows[0];
    if (!row || new Date(row.expires_at) <= new Date()) return false;

    await withTransaction(async (client) => {
      await client.query('UPDATE users SET email_verified = true WHERE id = $1', [row.user_id]);
      await client.query('DELETE FROM email_verification_tokens WHERE user_id = $1', [row.user_id]);
    });
    return true;
  } catch (err) {
    logError('verify-email', err);
    return false;
  }
}

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const ok = typeof token === 'string' && token.length > 0 ? await verifyToken(token) : false;

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-slate-950 px-6 text-center">
      <div className="max-w-sm space-y-5">
        {ok ? (
          <>
            <CheckCircle2 size={56} className="mx-auto text-lime-400" aria-hidden="true" />
            <h1 className="text-2xl font-black text-white">¡Correo verificado!</h1>
            <p className="text-sm text-slate-400">
              Tu dirección quedó confirmada. Ya puedes seguir entrenando.
            </p>
          </>
        ) : (
          <>
            <XCircle size={56} className="mx-auto text-rose-400" aria-hidden="true" />
            <h1 className="text-2xl font-black text-white">Enlace inválido o expirado</h1>
            <p className="text-sm text-slate-400">
              El enlace de verificación no es válido o ya expiró. Puedes solicitar uno nuevo desde
              Ajustes.
            </p>
          </>
        )}
        <Link
          href="/dashboard"
          className="inline-block rounded-xl bg-lime-400 px-6 py-3 text-sm font-bold text-black transition-colors hover:bg-lime-300"
        >
          Ir al panel
        </Link>
      </div>
    </div>
  );
}
