import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export default function LegalLayout({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-[100dvh] bg-slate-950 text-slate-300">
      <header className="border-b border-slate-800/60 px-5 py-4 pt-[calc(1rem+env(safe-area-inset-top))]">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-lime-400"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Volver al inicio
          </Link>
          <span className="text-sm font-bold tracking-wide text-lime-400">Training Day</span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5 py-10 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
        <h1 className="text-2xl font-black text-white">{title}</h1>
        <p className="mt-1 text-xs text-slate-500">Última actualización: {updated}</p>
        <div className="mt-8 space-y-4 text-sm leading-relaxed [&_a]:text-lime-400 [&_a]:underline [&_h2]:mb-2 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-white [&_li]:ml-4 [&_li]:list-disc [&_strong]:text-slate-100 [&_ul]:space-y-1">
          {children}
        </div>
      </main>
    </div>
  );
}
