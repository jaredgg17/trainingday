import Link from 'next/link';
import { Sparkles } from 'lucide-react';

export default function DashboardEmpty() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-lime-400/10 border border-lime-400/20 mb-6">
        <Sparkles className="text-lime-400" size={30} />
      </div>
      <h2 className="text-2xl font-black text-white mb-2">
        Aún no tienes un plan activo
      </h2>
      <p className="text-slate-400 text-sm max-w-xs leading-relaxed mb-8">
        Completa la configuración inicial para que la IA genere tu rutina y menú personalizados.
      </p>
      <Link
        href="/onboarding"
        className="flex items-center gap-2 rounded-xl bg-lime-400 px-6 py-3 text-sm font-bold text-black hover:bg-lime-300 transition-colors"
      >
        <Sparkles size={16} />
        Generar mi plan
      </Link>
    </div>
  );
}
