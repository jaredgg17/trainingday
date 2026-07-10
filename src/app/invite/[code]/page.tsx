import Link from 'next/link';
import { Flame, XCircle } from 'lucide-react';
import { auth } from '@/auth';
import { getInviterProfile } from '@/lib/league';
import { DISPLAY_ID_RE } from '@/lib/league';
import BrandLogo from '@/components/ui/BrandLogo';
import InviteActions from '@/components/invite/InviteActions';

/**
 * Landing pública del link de invitación viral (Fase 4A-3).
 * `code` es el display_id de 6 dígitos del que invita. Queda fuera de las
 * PROTECTED_PAGES de src/proxy.ts a propósito: el visitante puede no tener cuenta.
 */

export const dynamic = 'force-dynamic';

function InviterAvatar({ avatar, name }: { avatar: string | null; name: string }) {
  return (
    <div className="mx-auto h-20 w-20 overflow-hidden rounded-full ring-4 ring-lime-400/30">
      {avatar ? (
        // Puede ser data URL base64 (subido) o URL de Google → <img> plano.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatar} alt={name} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center bg-slate-800 text-2xl font-black text-lime-400">
          {(name.charAt(0) || '?').toUpperCase()}
        </span>
      )}
    </div>
  );
}

export default async function InvitePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const inviter = DISPLAY_ID_RE.test(code)
    ? await getInviterProfile(parseInt(code, 10))
    : null;

  if (!inviter) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-slate-950 px-6 text-center">
        <div className="max-w-sm space-y-5">
          <XCircle size={56} className="mx-auto text-rose-400" aria-hidden="true" />
          <h1 className="text-2xl font-black text-white">Invitación inválida</h1>
          <p className="text-sm text-slate-400">
            Este link de invitación no existe o ya no está disponible. Pídele a tu amigo que te
            mande uno nuevo, o entra directo.
          </p>
          <Link
            href="/"
            className="inline-block rounded-xl bg-lime-400 px-6 py-3 text-sm font-bold text-black transition-colors hover:bg-lime-300"
          >
            Ir a Training Day
          </Link>
        </div>
      </div>
    );
  }

  const session = await auth();
  const hasSession = Boolean(session?.user?.id);
  const isSelf = session?.user?.id === inviter.id;

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-slate-950 px-6 py-10">
      <div className="w-full max-w-sm space-y-6 text-center">
        <div className="flex justify-center">
          <BrandLogo
            logoSize={30}
            showTextOnMobile
            textClass="font-bold tracking-wide text-xl text-lime-400"
          />
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <InviterAvatar avatar={inviter.avatar} name={inviter.name} />
          <div>
            <h1 className="text-xl font-black text-white">{inviter.name}</h1>
            <p className="mt-1 flex items-center justify-center gap-1.5 text-sm font-bold text-lime-400">
              <Flame size={16} aria-hidden="true" />
              {inviter.streak} {inviter.streak === 1 ? 'día' : 'días'} de racha
            </p>
          </div>

          {isSelf ? (
            <>
              <p className="text-sm text-slate-400">
                Este es tu propio link de invitación. Compártelo con tus amigos para que se unan a
                tu Liga.
              </p>
              <Link
                href="/dashboard"
                className="inline-block rounded-xl bg-lime-400 px-6 py-3 text-sm font-bold text-black transition-colors hover:bg-lime-300"
              >
                Volver a mi dashboard
              </Link>
            </>
          ) : hasSession ? (
            <>
              <p className="text-sm text-slate-300">
                ¿Agregar a <span className="font-bold text-white">{inviter.name}</span> como amigo?
                Verán la racha del otro y podrán mandarse ánimo cada día.
              </p>
              <InviteActions mode="connect" code={code} inviterName={inviter.name} />
            </>
          ) : (
            <>
              <p className="text-sm text-slate-300">
                <span className="font-bold text-white">{inviter.name}</span> te reta a competir en
                su Liga esta semana. Crea tu cuenta para ver su racha y unirte.
              </p>
              <InviteActions mode="signup" code={code} inviterName={inviter.name} />
              <p className="text-xs text-slate-500">
                Al unirte por este link, ambos ganan un 🧊 amuleto de racha.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
