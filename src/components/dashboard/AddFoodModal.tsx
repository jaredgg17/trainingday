'use client';

import { useCallback, useState } from 'react';
import { X, PackagePlus, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { createFoodProduct, addFoodLog } from '@/app/dashboard/actions';
import { useDialog } from '@/hooks/useDialog';

interface AddFoodModalProps {
  /** Código de barras prellenado (viene del buscador). */
  barcode: string;
  /** Cierra el modal sin haber guardado. */
  onClose: () => void;
  /** Se llama tras guardar + registrar correctamente (el padre refresca). */
  onSuccess: () => void;
}

// Topes alineados con createFoodProductSchema / per100gSchema (servidor).
const CAL_MAX = 1000;
const MACRO_MAX = 100;
const QTY_MAX = 5000;

export default function AddFoodModal({ barcode, onClose, onSuccess }: AddFoodModalProps) {
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [servingSize, setServingSize] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [quantity, setQuantity] = useState('100');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Una vez guardado, cerrar debe refrescar para no dejar datos viejos.
  const handleClose = useCallback(() => {
    if (submitting) return;
    if (done) onSuccess();
    else onClose();
  }, [submitting, done, onSuccess, onClose]);

  const dialogRef = useDialog<HTMLDivElement>(true, handleClose);

  function validate(): string | null {
    if (name.trim().length === 0) return 'El nombre es obligatorio.';

    const fields: { value: string; label: string; max: number }[] = [
      { value: calories, label: 'Las calorías', max: CAL_MAX },
      { value: protein, label: 'La proteína', max: MACRO_MAX },
      { value: carbs, label: 'Los carbos', max: MACRO_MAX },
      { value: fat, label: 'La grasa', max: MACRO_MAX },
    ];
    for (const f of fields) {
      const n = Number(f.value);
      if (f.value.trim() === '' || !Number.isFinite(n) || n < 0) {
        return `${f.label} debe ser un número válido (≥ 0).`;
      }
      if (n > f.max) return `${f.label} excede el máximo permitido (${f.max} por 100 g).`;
    }

    if (servingSize.trim() !== '') {
      const s = Number(servingSize);
      if (!Number.isFinite(s) || s < 0 || s > QTY_MAX) {
        return 'El tamaño de porción no es válido.';
      }
    }

    const qty = Number(quantity);
    if (quantity.trim() === '' || !Number.isFinite(qty) || qty <= 0 || qty > QTY_MAX) {
      return 'Indica una cantidad válida en gramos (1 a 5000).';
    }
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const per100g = {
        calories: Number(calories),
        protein_g: Number(protein),
        carbs_g: Number(carbs),
        fat_g: Number(fat),
      };

      // 1) Crear (o recuperar) el producto en el catálogo compartido.
      const created = await createFoodProduct({
        barcode,
        name: name.trim(),
        brand: brand.trim(),
        servingSizeG: servingSize.trim() === '' ? null : Number(servingSize),
        per100g,
      });
      if (!created.success) {
        setError(created.error);
        return;
      }

      // 2) Registrarlo de una vez en el día del usuario que lo creó.
      const logged = await addFoodLog({
        productId: created.product.id,
        name: created.product.name,
        quantityG: Number(quantity),
        per100g: {
          calories: created.product.calories,
          protein_g: created.product.protein_g,
          carbs_g: created.product.carbs_g,
          fat_g: created.product.fat_g,
        },
      });
      if (!logged.success) {
        // El producto SÍ quedó guardado para todos; solo falló el registro del día.
        setError(`Guardamos el producto, pero no se pudo registrar en tu día: ${logged.error}`);
        return;
      }

      setDone(true);
    } catch {
      setError('No se pudo guardar. Intenta de nuevo.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={handleClose} />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-food-title"
        className="relative z-10 max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl border
          border-slate-800 bg-slate-950 p-6 shadow-2xl"
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PackagePlus size={18} className="text-lime-400" />
            <h2 id="add-food-title" className="text-lg font-black text-white">
              Agregar producto
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500
              transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-40"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {done ? (
          <div className="space-y-4 text-center">
            <CheckCircle2 size={40} className="mx-auto text-lime-400" />
            <div>
              <p className="text-base font-bold text-white">
                Gracias, este producto ya queda disponible para todos.
              </p>
              <p className="mt-1 text-sm text-slate-400">
                Lo agregamos a tu día ({Number(quantity)} g).
              </p>
            </div>
            <button
              type="button"
              onClick={onSuccess}
              className="w-full rounded-xl bg-lime-400 py-3 text-sm font-bold text-slate-950
                transition-colors hover:bg-lime-300"
            >
              Listo
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs text-slate-400">
              No encontramos este producto. Agrega su información (por 100 g) y quedará disponible
              para toda la comunidad.
            </p>

            <Field label="Código de barras">
              <input
                type="text"
                value={barcode}
                readOnly
                className="w-full cursor-not-allowed rounded-xl border border-slate-800 bg-slate-900
                  px-3 py-2.5 text-sm text-slate-400"
              />
            </Field>

            <Field label="Nombre *">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={200}
                placeholder="Ej. Galletas de avena"
                className={inputClass}
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Marca">
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  maxLength={120}
                  placeholder="Opcional"
                  className={inputClass}
                />
              </Field>
              <Field label="Porción (g)">
                <input
                  type="number"
                  min="0"
                  max={QTY_MAX}
                  value={servingSize}
                  onChange={(e) => setServingSize(e.target.value)}
                  placeholder="Opcional"
                  className={inputClass}
                />
              </Field>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Información nutrimental por 100 g
              </p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Calorías (kcal) *">
                  <input type="number" min="0" max={CAL_MAX} value={calories}
                    onChange={(e) => setCalories(e.target.value)} placeholder="0" className={inputClass} />
                </Field>
                <Field label="Proteína (g) *">
                  <input type="number" min="0" max={MACRO_MAX} value={protein}
                    onChange={(e) => setProtein(e.target.value)} placeholder="0" className={inputClass} />
                </Field>
                <Field label="Carbos (g) *">
                  <input type="number" min="0" max={MACRO_MAX} value={carbs}
                    onChange={(e) => setCarbs(e.target.value)} placeholder="0" className={inputClass} />
                </Field>
                <Field label="Grasa (g) *">
                  <input type="number" min="0" max={MACRO_MAX} value={fat}
                    onChange={(e) => setFat(e.target.value)} placeholder="0" className={inputClass} />
                </Field>
              </div>
            </div>

            <Field label="Cantidad a registrar hoy (g) *">
              <input
                type="number"
                min="1"
                max={QTY_MAX}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className={inputClass}
              />
            </Field>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-800/50 bg-red-950/30 px-3 py-2.5">
                <AlertCircle size={14} className="mt-0.5 shrink-0 text-red-400" />
                <p className="text-xs text-red-400">{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-lime-400 py-3
                text-sm font-bold text-slate-950 transition-colors hover:bg-lime-300 disabled:opacity-60"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : <PackagePlus size={16} />}
              Guardar y registrar
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white ' +
  'placeholder:text-slate-600 focus:border-lime-400/50 focus:outline-none';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-slate-400">{label}</span>
      {children}
    </label>
  );
}
