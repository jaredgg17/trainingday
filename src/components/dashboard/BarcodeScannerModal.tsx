'use client';

import { useEffect, useRef, useState } from 'react';
import { X, Camera, AlertCircle, Loader2 } from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { useDialog } from '@/hooks/useDialog';

interface BarcodeScannerModalProps {
  /** Se llama con el código detectado; el padre cierra y busca el producto. */
  onDetected: (code: string) => void;
  /** Cierra el escáner sin detectar nada (X, backdrop o Escape). */
  onClose: () => void;
}

// El <div> donde html5-qrcode inyecta el <video>. Id fijo: solo hay un escáner
// a la vez.
const READER_ID = 'barcode-reader';

// Solo formatos de códigos de barras de producto. Restringirlos acelera el
// decodificado y evita falsos positivos con QR u otros simbología.
const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
];

export default function BarcodeScannerModal({ onDetected, onClose }: BarcodeScannerModalProps) {
  const dialogRef = useDialog<HTMLDivElement>(true, onClose);
  const [error, setError] = useState<string | null>(null);

  // onDetected en una ref: start() es asíncrono y no queremos reiniciar la
  // cámara si el padre recrea el callback entre renders.
  const onDetectedRef = useRef(onDetected);
  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    let cancelled = false; // el efecto se limpió (modal desmontado)
    let detected = false; // ya entregamos un código: no volver a disparar
    let stopping: Promise<void> | null = null;

    const instance = new Html5Qrcode(READER_ID, {
      formatsToSupport: SUPPORTED_FORMATS,
      verbose: false,
    });

    // Idempotente: detener y liberar la cámara una sola vez. Ignora el error de
    // "no está escaneando" (nunca arrancó o ya se detuvo).
    function stop(): Promise<void> {
      if (stopping) return stopping;
      stopping = instance
        .stop()
        .then(() => {
          try {
            instance.clear();
          } catch {
            /* nada que limpiar */
          }
        })
        .catch(() => {
          /* ya detenida o nunca arrancó */
        });
      return stopping;
    }

    instance
      .start(
        { facingMode: 'environment' },
        {
          fps: 10,
          // Recuadro ancho: los códigos de barras son horizontales.
          qrbox: (viewfinderWidth: number) => {
            const width = Math.max(160, Math.min(viewfinderWidth - 40, 320));
            return { width, height: Math.round(width * 0.55) };
          },
        },
        (decoded) => {
          if (detected || cancelled) return;
          detected = true;
          void stop().finally(() => {
            if (!cancelled) onDetectedRef.current(decoded);
          });
        },
        () => {
          /* fallo de decodificado por frame: es lo normal, ignorar */
        }
      )
      .then(() => {
        // Si el modal se desmontó mientras la cámara arrancaba, apagarla ya.
        if (cancelled) void stop();
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            'No pudimos acceder a tu cámara. Revisa los permisos del navegador o usa la búsqueda manual.'
          );
        }
      });

    return () => {
      cancelled = true;
      void stop();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Escanear código de barras"
        className="flex h-full w-full flex-col"
      >
        <div className="flex items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2">
            <Camera size={18} className="text-cyan-400" aria-hidden="true" />
            <h2 className="text-base font-black text-white">Escanear código de barras</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar escáner"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300
              transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center px-4 pb-8">
          {error ? (
            <div className="w-full max-w-sm rounded-2xl border border-red-800/50 bg-red-950/30 p-6 text-center">
              <AlertCircle size={28} className="mx-auto mb-3 text-red-400" aria-hidden="true" />
              <p className="text-sm text-red-300">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 w-full rounded-xl bg-cyan-500 py-2.5 text-sm font-bold text-slate-950
                  transition-colors hover:bg-cyan-400"
              >
                Volver a la búsqueda manual
              </button>
            </div>
          ) : (
            <>
              <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-cyan-500/30 bg-black">
                {/* html5-qrcode inyecta aquí el <video>. */}
                <div id={READER_ID} className="w-full" />
              </div>
              <p className="mt-5 flex items-center gap-2 text-sm text-slate-400">
                <Loader2 size={14} className="animate-spin text-cyan-400" aria-hidden="true" />
                Apunta al código de barras del producto
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
