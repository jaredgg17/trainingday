import { WifiOff } from 'lucide-react';

export default function OfflinePage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-slate-950 px-6 text-center">
      <div className="max-w-sm space-y-4">
        <WifiOff size={48} className="mx-auto text-slate-500" aria-hidden="true" />
        <h1 className="text-2xl font-black text-white">Sin conexión</h1>
        <p className="text-sm text-slate-400">
          No pudimos cargar esta página. Revisa tu conexión a internet e inténtalo de nuevo.
        </p>
      </div>
    </div>
  );
}
