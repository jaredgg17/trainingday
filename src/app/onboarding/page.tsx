'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useAnimationControls } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { ChevronLeft, Sparkles, Loader2, AlertCircle } from 'lucide-react';
import Image from 'next/image';
import { getAuthState } from '@/app/onboarding/actions';
import ProgressBar from '@/components/onboarding/ProgressBar';
import BrandLogo from '@/components/ui/BrandLogo';
import StepRegister from '@/components/onboarding/StepRegister';
import StepBiometrics from '@/components/onboarding/StepBiometrics';
import StepLifestyle from '@/components/onboarding/StepLifestyle';
import StepNutrition from '@/components/onboarding/StepNutrition';
import StepTraining from '@/components/onboarding/StepTraining';
import StepGoals from '@/components/onboarding/StepGoals';
import Preloader from '@/components/ui/Preloader';

export interface OnboardingFormData {
  // Paso 1: Tu perfil
  firstName: string;
  lastName: string;
  age: string;
  gender: 'male' | 'female' | 'other' | '';
  heightCm: string;
  weightKg: string;
  // Paso 2: Tu estilo de vida
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active' | '';
  trainingLocation: 'home' | 'gym' | '';
  weeklyTimeHours: string;
  jobType: 'sedentary' | 'light' | 'active' | '';
  sleepHours: number; // 4-10
  stressLevel: number; // 1-5
  mealsPerDayHabit: number; // 2-6
  // Paso 3: Tu alimentación
  dietType: 'omnivore' | 'vegetarian' | 'vegan' | 'gluten_free' | 'lactose_free' | '';
  dietaryPreferences: string[];
  dietaryCustom: string;
  foodRestrictions: string;
  supplements: string[];
  // Paso 4: Tu entrenamiento
  equipment: 'full_gym' | 'dumbbells' | 'bodyweight' | '';
  experienceLevel: 'beginner' | 'intermediate' | 'advanced' | '';
  physicalLimitations: string;
  medicalRestrictions: string;
  // Paso 5: Tus objetivos
  mainGoal: 'lose_weight' | 'gain_muscle' | 'maintain' | 'endurance' | '';
  targetWeightLoss: string;
  weeklyWeightGoalKg: '0.25' | '0.50' | '0.75' | '1.00' | '';
  // Consentimiento explícito (aviso médico + términos) antes de generar el plan.
  consent: boolean;
}

const INITIAL_DATA: OnboardingFormData = {
  firstName: '',
  lastName: '',
  age: '',
  gender: '',
  heightCm: '',
  weightKg: '',
  activityLevel: '',
  trainingLocation: '',
  weeklyTimeHours: '',
  jobType: '',
  sleepHours: 7,
  stressLevel: 3,
  mealsPerDayHabit: 3,
  dietType: '',
  dietaryPreferences: [],
  dietaryCustom: '',
  foodRestrictions: '',
  supplements: [],
  equipment: '',
  experienceLevel: '',
  physicalLimitations: '',
  medicalRestrictions: '',
  mainGoal: '',
  targetWeightLoss: '',
  weeklyWeightGoalKg: '',
  consent: false,
};

// ── Borrador del onboarding en localStorage ───────────────────────────────
// Persiste lo que el usuario va capturando para que no pierda nada si recarga o
// abandona. NO se persiste `consent`: el consentimiento médico debe reafirmarse.
const DRAFT_KEY = 'td_onboarding_draft';

function loadDraft(): Partial<OnboardingFormData> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Partial<OnboardingFormData>) : null;
  } catch {
    return null;
  }
}

function saveDraft(data: OnboardingFormData): void {
  if (typeof window === 'undefined') return;
  try {
    const { consent, ...rest } = data;
    void consent; // excluido del borrador a propósito
    localStorage.setItem(DRAFT_KEY, JSON.stringify(rest));
  } catch {
    // localStorage bloqueado (modo privado/cuota) — ignorar.
  }
}

function clearDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignorar
  }
}

// Step 0 = register, steps 1-5 = form data
const FORM_STEPS = 5;
const STEP_LABELS = ['Tu perfil', 'Estilo de vida', 'Alimentación', 'Entrenamiento', 'Tus objetivos'];

// Transición deslizante horizontal con física de resorte elástica. `dir` = 1
// (avance, entra desde la derecha) o -1 (retroceso, entra desde la izquierda).
const stepVariants = {
  enter: (dir: number) => ({ x: dir >= 0 ? 70 : -70, opacity: 0 }),
  center: {
    x: 0,
    opacity: 1,
    transition: { type: 'spring' as const, stiffness: 300, damping: 30 },
  },
  exit: (dir: number) => ({
    x: dir >= 0 ? -70 : 70,
    opacity: 0,
    transition: { duration: 0.18, ease: 'easeIn' as const },
  }),
};

function getStepValidity(step: number, data: OnboardingFormData): boolean {
  switch (step) {
    case 1:
      return !!(
        data.firstName.trim() &&
        data.lastName.trim() &&
        data.gender &&
        data.age &&
        data.heightCm &&
        data.weightKg
      );
    case 2:
      return !!(data.activityLevel && data.trainingLocation && data.weeklyTimeHours && data.jobType);
    case 3: {
      if (!data.dietType) return false;
      if (data.dietaryPreferences.includes('Otro') && !data.dietaryCustom.trim()) return false;
      return true;
    }
    case 4:
      return !!(data.equipment && data.experienceLevel);
    case 5: {
      if (!data.mainGoal) return false;
      if (data.mainGoal === 'lose_weight' && (!data.targetWeightLoss || !data.weeklyWeightGoalKg)) {
        return false;
      }
      if (!data.consent) return false;
      return true;
    }
    default:
      return true;
  }
}

// Estado de carga neutro y limpio: se muestra mientras NextAuth resuelve la
// sesión o mientras verificamos el perfil en BD. Respeta 100dvh y safe-areas.
function NeutralLoader({ message = 'Cargando tu Training Day…' }: { message?: string }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-slate-950 px-6
      pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <Image
        src="/logobg.png"
        alt="Training Day"
        width={76}
        height={76}
        className="animate-pulse"
        priority
      />
      <div className="flex items-center gap-2 text-slate-500">
        <Loader2 size={15} className="animate-spin text-lime-400" />
        <span className="text-sm tracking-wide">{message}</span>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const { status } = useSession();

  const [currentStep, setCurrentStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [formData, setFormData] = useState<OnboardingFormData>(INITIAL_DATA);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPlanReady, setIsPlanReady] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  // Sacudida del botón "Siguiente" cuando el paso actual no es válido (2I).
  const nextControls = useAnimationControls();

  // Gate para sesiones autenticadas:
  //  'unknown'  → todavía no verificamos el perfil en BD (mostrar carga limpia)
  //  'redirect' → el perfil existe → disparar Preloader y redirigir al dashboard
  //  'form'     → no hay perfil → continuar con el formulario de onboarding
  const [authGate, setAuthGate] = useState<'unknown' | 'redirect' | 'form'>('unknown');
  // gateStarted permite mostrar la carga limpia en cuanto inicia el login desde
  // StepRegister, sin esperar a que useSession refresque su status en el cliente.
  const [gateStarted, setGateStarted] = useState(false);

  // ── Autosave del borrador ────────────────────────────────────────────────
  // Restaura al montar (en continuación asíncrona para respetar la regla
  // react-hooks/set-state-in-effect) y autoguarda en cada cambio una vez
  // restaurado. El guard evita pisar el borrador con los valores iniciales.
  const draftRestored = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      const draft = loadDraft();
      // `consent` nunca se restaura: debe reafirmarse en esta sesión.
      if (draft && !cancelled) setFormData((prev) => ({ ...prev, ...draft, consent: prev.consent }));
      draftRestored.current = true;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!draftRestored.current) return;
    saveDraft(formData);
  }, [formData]);

  // Aplica el resultado de la verificación de forma IDEMPOTENTE: solo decide si
  // el gate sigue en 'unknown'. Así da igual cuántas veces se dispare (el efecto,
  // su doble invocación en StrictMode, o handleAuthenticated): el primer
  // resultado gana y los siguientes son no-ops. Sin refs frágiles → sin atascos.
  function applyProfileResult(hasProfile: boolean) {
    setAuthGate((prev) => (prev !== 'unknown' ? prev : hasProfile ? 'redirect' : 'form'));
    if (!hasProfile) setCurrentStep((s) => (s === 0 ? 1 : s));
  }

  // Cubre el caso "llegué a /onboarding con una sesión ya activa" (sin pasar por
  // StepRegister). El setState vive dentro de la continuación asíncrona del IIFE
  // (tras el await) → respeta react-hooks/set-state-in-effect. La bandera
  // `cancelled` descarta el resultado de la corrida cancelada por StrictMode,
  // y la siguiente corrida lo aplica → nunca se queda colgado en 'unknown'.
  // Aquí `status === 'authenticated'` ya garantiza que la cookie es válida en el
  // cliente, así que el server action SÍ verá la sesión: aplicamos su veredicto.
  useEffect(() => {
    if (status !== 'authenticated') return;
    let cancelled = false;

    (async () => {
      let hasProfile = false;
      try {
        const state = await getAuthState();
        hasProfile = state.hasProfile;
      } catch {
        hasProfile = false; // ante error de verificación, permitir el onboarding
      }
      if (!cancelled) applyProfileResult(hasProfile);
    })();

    return () => { cancelled = true; };
  }, [status]);

  const isCurrentStepValid = getStepValidity(currentStep, formData);

  function updateFormData(partial: Partial<OnboardingFormData>) {
    setFormData((prev) => ({ ...prev, ...partial }));
  }

  // StepRegister avisa de un login/registro exitoso. La sesión ya quedó escrita
  // (cookie) por NextAuth, pero esa cookie httpOnly puede tardar un instante en
  // ser visible para el server action que la lee. Si `auth()` aún no ve la sesión
  // (`authenticated:false`) NO debemos mandar al usuario al formulario: sería el
  // bug clásico "login de cuenta existente → onboarding". Reintentamos con una
  // espera corta hasta que la sesión sea visible; solo entonces decidimos
  // dashboard (perfil existe) vs. formulario (perfil falta). Si tras los intentos
  // sigue sin verse, dejamos que el efecto de `useSession` (status) resuelva: la
  // pantalla mientras tanto muestra la carga "Verificando tu cuenta…", no el form.
  async function handleAuthenticated() {
    setGateStarted(true); // carga limpia inmediata mientras verificamos

    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const state = await getAuthState();
        if (state.authenticated) {
          applyProfileResult(state.hasProfile);
          return;
        }
      } catch {
        // error transitorio de red/BD → reintentar
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  function handleNext() {
    if (currentStep < FORM_STEPS && isCurrentStepValid) {
      setDirection(1);
      setCurrentStep((s) => s + 1);
    }
  }

  function handleBack() {
    if (currentStep > 1) {
      setDirection(-1);
      setCurrentStep((s) => s - 1);
    }
  }

  async function handleGenerate() {
    if (!isCurrentStepValid) return;
    setApiError(null);
    setIsGenerating(true);

    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        setApiError('La IA está saturada de peso, por favor intenta presionar el botón de nuevo.');
        setIsGenerating(false);
        return;
      }

      // Plan generado: el borrador ya no hace falta.
      clearDraft();

      // Plan ready — swap loading screen for the welcome Preloader animation.
      // onComplete will handle the router.push once the animation finishes.
      setIsGenerating(false);
      setIsPlanReady(true);
    } catch {
      setApiError('La IA está saturada de peso, por favor intenta presionar el botón de nuevo.');
      setIsGenerating(false);
    }
  }

  // ── Welcome Preloader — fires after plan generation completes ────────────
  if (isPlanReady) {
    return <Preloader onComplete={() => router.push('/dashboard')} />;
  }

  // ── Loading / generating screen ──────────────────────────────────────────
  if (isGenerating) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-slate-950 px-6">
        <div className="w-full max-w-sm text-center space-y-6">
          <div className="flex flex-col items-center gap-3">
            <Image
              src="/logobg.png"
              alt="Training Day"
              width={96}
              height={96}
              className="animate-pulse"
              priority
            />
            <p className="text-sm font-light text-slate-400 tracking-wide">
              Preparando tu Training Day…
            </p>
          </div>
          <div>
            <p className="text-slate-500 text-sm leading-relaxed">
              La IA está diseñando tu rutina semanal y menú personalizado.<br />
              Esto toma solo unos segundos…
            </p>
          </div>

          <div className="space-y-3 text-left">
            <p className="text-xs text-slate-500 font-medium uppercase tracking-widest mb-3">Preparando</p>
            {['Rutina de entrenamiento semanal', 'Menú y macronutrientes', 'Lista de compras'].map((label, i) => (
              <div key={label} className="flex items-center gap-3">
                <Loader2
                  size={14}
                  className="text-lime-400 animate-spin shrink-0"
                  style={{ animationDelay: `${i * 0.3}s` }}
                />
                <div
                  className="h-3 flex-1 rounded-full bg-slate-800 animate-pulse"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
                <span className="text-xs text-slate-500 shrink-0">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Gate de perfil → flujo épico ──────────────────────────────────────────
  // El perfil existe (verificado en BD): Preloader con su audio → dashboard.
  // Va primero y es independiente del status del cliente, porque la sesión ya
  // quedó confirmada en el servidor cuando userHasProfile() devolvió true.
  if (authGate === 'redirect') {
    return <Preloader onComplete={() => router.push('/dashboard')} />;
  }

  // ── Sesión cargando ───────────────────────────────────────────────────────
  // Mientras NextAuth resuelve la sesión NO evaluamos redirecciones ni
  // renderizamos el formulario: mostramos un estado de carga neutro y limpio.
  if (status === 'loading') {
    return <NeutralLoader />;
  }

  // ── Verificando perfil ────────────────────────────────────────────────────
  // Hay sesión (o acaba de iniciarse el login) pero aún no confirmamos el
  // perfil en BD: carga limpia, sin renderizar el formulario ni redirigir.
  if ((status === 'authenticated' || gateStarted) && authGate === 'unknown') {
    return <NeutralLoader message="Verificando tu cuenta…" />;
  }

  // ── Step 0: Registration ──────────────────────────────────────────────────
  if (currentStep === 0) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-slate-950">
        <header className="px-5 pb-4 pt-[calc(1.5rem+env(safe-area-inset-top))]">
          <BrandLogo logoSize={24} textClass="font-bold tracking-wide text-base text-lime-400" />
        </header>
        <main className="flex-1 overflow-y-auto overscroll-contain px-5 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-lg">
            <StepRegister onAuthenticated={handleAuthenticated} />
          </div>
        </main>
      </div>
    );
  }

  // ── Steps 1–3: Form data ──────────────────────────────────────────────────
  const isLastStep = currentStep === FORM_STEPS;

  return (
    <div className="flex h-[100dvh] flex-col bg-slate-950">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-slate-800/60 bg-slate-950/90 backdrop-blur-sm px-5 pb-4 pt-[calc(1.25rem+env(safe-area-inset-top))]">
        <div className="mx-auto max-w-lg space-y-3">
          <BrandLogo logoSize={24} textClass="font-bold tracking-wide text-base text-lime-400" />
          <ProgressBar
            currentStep={currentStep}
            totalSteps={FORM_STEPS}
            labels={STEP_LABELS}
          />
        </div>
      </header>

      {/* Step content — transición deslizante horizontal entre pasos */}
      <main className="flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-8">
        <div className="mx-auto max-w-lg">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            <motion.div
              key={currentStep}
              custom={direction}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              {currentStep === 1 && (
                <StepBiometrics data={formData} onChange={updateFormData} />
              )}
              {currentStep === 2 && (
                <StepLifestyle data={formData} onChange={updateFormData} />
              )}
              {currentStep === 3 && (
                <StepNutrition data={formData} onChange={updateFormData} />
              )}
              {currentStep === 4 && (
                <StepTraining data={formData} onChange={updateFormData} />
              )}
              {currentStep === 5 && (
                <StepGoals data={formData} onChange={updateFormData} />
              )}
            </motion.div>
          </AnimatePresence>

          {/* API error banner */}
          {apiError && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-800/60 bg-red-950/40 px-4 py-3">
              <AlertCircle size={15} className="text-red-400 mt-0.5 shrink-0" />
              <p className="text-sm text-red-400">{apiError}</p>
            </div>
          )}
        </div>
      </main>

      {/* Navigation footer */}
      <footer className="sticky bottom-0 border-t border-slate-800/60 bg-slate-950/90 backdrop-blur-sm px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-lg">
        {isLastStep && (
          <label className="mb-3 flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.consent}
              onChange={(e) => updateFormData({ consent: e.target.checked })}
              className="mt-0.5 h-4 w-4 shrink-0 accent-lime-400"
            />
            <span className="text-xs leading-relaxed text-slate-400">
              Entiendo que Training Day genera planes con IA y{' '}
              <strong className="text-slate-300">no sustituye el consejo médico profesional</strong>. Acepto la{' '}
              <a href="/privacidad" target="_blank" rel="noopener noreferrer" className="text-lime-400 underline">
                Política de Privacidad
              </a>{' '}
              y los{' '}
              <a href="/terminos" target="_blank" rel="noopener noreferrer" className="text-lime-400 underline">
                Términos
              </a>
              .
            </span>
          </label>
        )}
        <div className="flex items-center gap-3">
          {currentStep > 1 && (
            <button
              type="button"
              onClick={handleBack}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-700
                bg-slate-800 text-slate-300 hover:border-slate-600 hover:text-white transition-colors"
            >
              <ChevronLeft size={20} />
            </button>
          )}

          <motion.button
            type="button"
            animate={nextControls}
            onClick={() => {
              if (!isCurrentStepValid) {
                nextControls.start({ x: [0, -8, 8, -8, 8, 0], transition: { duration: 0.4 } });
                return;
              }
              if (isLastStep) handleGenerate();
              else handleNext();
            }}
            className={`
              flex h-12 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-bold
              transition-colors duration-150
              ${isCurrentStepValid
                ? 'bg-lime-400 text-black hover:bg-lime-300 active:scale-[0.98]'
                : 'bg-slate-800 text-slate-500'
              }
            `}
          >
            {isLastStep ? (
              <>
                <Sparkles size={16} />
                Crear mi plan
              </>
            ) : (
              'Siguiente'
            )}
          </motion.button>
          </div>
        </div>
      </footer>
    </div>
  );
}
