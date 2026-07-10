'use client';

import { useState, useSyncExternalStore, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Barcode, Search, Plus, Loader2, PackageX, CheckCircle2, PackagePlus, Camera } from 'lucide-react';
import { addFoodLog } from '@/app/dashboard/actions';
import { isMobileDevice } from '@/lib/device';
import AddFoodModal from './AddFoodModal';
import BarcodeScannerModal from './BarcodeScannerModal';
import type { FoodLookupResult, FoodProduct } from '@/types/dashboard';

// `isMobile` es un valor solo-cliente: useSyncExternalStore lo lee tras la
// hidratación (snapshot de servidor = false) sin provocar mismatch. No cambia
// durante la sesión, así que la suscripción es un no-op.
const subscribeIsMobile = () => () => {};
const getIsMobileServerSnapshot = () => false;

export default function FoodScanner() {
  const router = useRouter();
  const [barcode, setBarcode] = useState('');
  const [searchedCode, setSearchedCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<FoodLookupResult | null>(null);
  const [quantity, setQuantity] = useState('100');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const isMobile = useSyncExternalStore(
    subscribeIsMobile,
    isMobileDevice,
    getIsMobileServerSnapshot
  );

  // Búsqueda reutilizable: la usan tanto el submit del formulario manual como el
  // flujo de escaneo con cámara.
  async function runSearch(rawCode: string) {
    setError(null);
    setNotice(null);
    setResult(null);

    const code = rawCode.trim();
    if (!/^\d{8,14}$/.test(code)) {
      setError('Ingresa un código de barras válido (8 a 14 dígitos).');
      return;
    }
    setSearchedCode(code);

    setSearching(true);
    try {
      const res = await fetch(`/api/food/lookup?barcode=${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? 'No se pudo buscar el producto.');
        return;
      }
      setResult(data as FoodLookupResult);
    } catch {
      setError('Error de conexión. Inténtalo de nuevo.');
    } finally {
      setSearching(false);
    }
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    void runSearch(barcode);
  }

  // Código detectado por la cámara: rellena el campo, cierra el escáner y busca
  // de inmediato (el usuario ve el resultado sin volver a tocar "Buscar").
  function handleDetected(code: string) {
    setBarcode(code);
    setScannerOpen(false);
    void runSearch(code);
  }

  function handleAdd(product: FoodProduct) {
    setError(null);
    setNotice(null);

    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Indica una cantidad válida en gramos.');
      return;
    }

    startTransition(async () => {
      const res = await addFoodLog({
        productId: product.id,
        name: product.name,
        quantityG: qty,
        per100g: {
          calories: product.calories,
          protein_g: product.protein_g,
          carbs_g: product.carbs_g,
          fat_g: product.fat_g,
        },
      });
      if (!res.success) {
        setError(res.error ?? 'No se pudo registrar el aperitivo.');
        return;
      }
      setNotice(`Agregaste ${qty} g de ${product.name}.`);
      setResult(null);
      setBarcode('');
      setQuantity('100');
      router.refresh();
    });
  }

  function handleAddSuccess() {
    setAddOpen(false);
    setResult(null);
    setBarcode('');
    setSearchedCode('');
    setQuantity('100');
    setNotice('¡Listo! El producto quedó disponible para todos y lo registramos en tu día.');
    router.refresh();
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="mb-4">
        <p className="mb-1 text-xs font-bold uppercase tracking-widest text-cyan-400">Registrar aperitivo</p>
        <h3 className="text-xl font-black text-white">Buscar por código de barras</h3>
      </div>

      {/* Entrada manual del código de barras (Fase 1: sin cámara) */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Barcode
            size={18}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            type="text"
            inputMode="numeric"
            pattern="\d*"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value.replace(/\D/g, '').slice(0, 14))}
            placeholder="Ej. 7501055300013"
            aria-label="Código de barras"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 text-sm
              text-white placeholder:text-slate-600 focus:border-cyan-500/50 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={searching}
          className="flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-bold
            text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-60"
        >
          {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
          Buscar
        </button>
      </form>

      {isMobile && (
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 py-2.5 text-sm font-bold text-cyan-400 transition-colors hover:bg-cyan-500/20"
        >
          <Camera size={16} />
          Escanear con cámara
        </button>
      )}

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      {notice && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-lime-400">
          <CheckCircle2 size={16} /> {notice}
        </p>
      )}

      {/* Producto encontrado: tabla nutrimental por 100 g + cantidad + agregar */}
      {result?.found && (
        <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div className="mb-3">
            <p className="text-sm font-bold text-white">{result.product.name}</p>
            {result.product.brand && (
              <p className="text-xs text-slate-500">{result.product.brand}</p>
            )}
          </div>

          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Por 100 g
          </p>
          <div className="grid grid-cols-4 gap-2 text-center">
            <NutrientCell label="Calorías" value={result.product.calories} unit="kcal" color="text-white" />
            <NutrientCell label="Proteína" value={result.product.protein_g} unit="g" color="text-cyan-400" />
            <NutrientCell label="Carbos" value={result.product.carbs_g} unit="g" color="text-lime-400" />
            <NutrientCell label="Grasa" value={result.product.fat_g} unit="g" color="text-orange-400" />
          </div>

          <div className="mt-4 flex items-end gap-2">
            <label className="flex-1">
              <span className="mb-1 block text-xs text-slate-400">Cantidad (g)</span>
              <input
                type="number"
                min="1"
                max="5000"
                step="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm
                  text-white focus:border-lime-400/50 focus:outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => handleAdd(result.product)}
              disabled={isPending}
              className="flex items-center gap-1.5 rounded-xl bg-lime-400 px-4 py-2.5 text-sm font-bold
                text-slate-950 transition-colors hover:bg-lime-300 disabled:opacity-60"
            >
              {isPending ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              Agregar
            </button>
          </div>
        </div>
      )}

      {/* No encontrado: CTA placeholder (se conecta en Fase 2) */}
      {result && !result.found && (
        <div className="mt-5 rounded-xl border border-dashed border-slate-700 bg-slate-950 p-4 text-center">
          <PackageX size={22} className="mx-auto mb-2 text-slate-600" />
          <p className="text-sm font-semibold text-slate-300">Producto no encontrado</p>
          <p className="mt-1 text-xs text-slate-500">
            No está en nuestro catálogo ni en Open Food Facts.
          </p>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-lime-400 px-4 py-2 text-xs
              font-bold text-slate-950 transition-colors hover:bg-lime-300"
          >
            <PackagePlus size={14} />
            Agrégalo al catálogo
          </button>
        </div>
      )}

      {addOpen && (
        <AddFoodModal
          barcode={searchedCode}
          onClose={() => setAddOpen(false)}
          onSuccess={handleAddSuccess}
        />
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          onDetected={handleDetected}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}

function NutrientCell({
  label,
  value,
  unit,
  color,
}: {
  label: string;
  value: number;
  unit: string;
  color: string;
}) {
  return (
    <div className="rounded-lg bg-slate-900 py-2">
      <p className={`text-sm font-black ${color}`}>{Math.round(value * 10) / 10}</p>
      <p className="text-[10px] text-slate-500">
        {label} ({unit})
      </p>
    </div>
  );
}
