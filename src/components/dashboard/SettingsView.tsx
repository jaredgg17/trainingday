'use client';

import { useState, useTransition, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { signOut } from 'next-auth/react';
import {
  User,
  Dumbbell,
  TrendingDown,
  Scale,
  Volume2,
  Sparkles,
  Droplets,
  Minus,
  Plus,
  LogOut,
  Info,
  Loader2,
  Check,
  AlertCircle,
  Sparkle,
  KeyRound,
  Download,
  Trash2,
  Bell,
  Camera,
  Copy,
  IdCard,
  Palette,
} from 'lucide-react';
import {
  updateFitnessProfile,
  changePassword,
  deleteAccount,
  updateUserProfile,
  updateUserAvatar,
} from '@/app/dashboard/actions';
import { setActiveFrame } from '@/app/dashboard/recovery-actions';
import AvatarFrame from './AvatarFrame';
import { fullName, effectiveAvatar, avatarInitials } from '@/lib/user-display';
import { PASSWORD_MIN } from '@/lib/password';
import { enableNotifications, type PushResult } from '@/lib/push';
import {
  useSettings,
  updateSettings,
  HYDRATION_STEP,
  HYDRATION_MIN,
  HYDRATION_MAX,
} from '@/lib/settings';
import type { UserIdentity, FitnessProfile, MainGoal, ProfileFrame } from '@/types/dashboard';

interface SettingsViewProps {
  userIdentity: UserIdentity;
  fitnessProfile: FitnessProfile | null;
  /** Marcos de perfil desbloqueados (Reto de Descanso). */
  unlockedFrames: ProfileFrame[];
  /** Marco actualmente equipado (id) o null. */
  activeFrameId: string | null;
}

/** Círculo de preview del avatar dentro de un marco. */
function FramePreview({ avatar, initials }: { avatar: string | null; initials: string }) {
  return avatar ? (
    // Avatar = data URL (subido) o URL de Google → <img> plano.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={avatar} alt="" className="h-12 w-12 rounded-full object-cover" />
  ) : (
    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800 text-sm font-black text-lime-400">
      {initials}
    </span>
  );
}

const GOALS: { id: MainGoal; label: string; Icon: typeof Dumbbell; accent: string }[] = [
  { id: 'gain_muscle', label: 'Ganar Masa', Icon: Dumbbell, accent: 'lime' },
  { id: 'lose_weight', label: 'Perder Grasa', Icon: TrendingDown, accent: 'cyan' },
  { id: 'maintain', label: 'Mantenerse', Icon: Scale, accent: 'zinc' },
];

// ── Animaciones de montaje (fade-in + slide sutil desde abajo) ───────────────
const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.02 } },
};
const item = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 260, damping: 26 } },
};

// ── Switch estilizado (Framer Motion) ────────────────────────────────────────
function Switch({
  checked,
  onChange,
  color = 'lime',
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  color?: 'lime' | 'cyan';
  label: string;
}) {
  const onBg = color === 'lime' ? 'bg-lime-400' : 'bg-cyan-500';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-[3.25rem] shrink-0 rounded-full transition-colors duration-200 ${
        checked ? onBg : 'bg-zinc-700'
      }`}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 34 }}
        className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-md ${
          checked ? 'right-0.5' : 'left-0.5'
        }`}
      />
    </button>
  );
}

// ── Tarjeta de sección agrupada (estilo iOS) ─────────────────────────────────
function Section({
  title,
  Icon,
  children,
}: {
  title: string;
  Icon: typeof User;
  children: React.ReactNode;
}) {
  return (
    <motion.section variants={item} className="space-y-2.5">
      <div className="flex items-center gap-2 px-1">
        <Icon size={15} className="text-lime-400" />
        <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400">{title}</h2>
      </div>
      <div className="overflow-hidden rounded-2xl border border-zinc-800/70 bg-zinc-900/50 backdrop-blur">
        {children}
      </div>
    </motion.section>
  );
}

function Row({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`px-4 py-4 ${className}`}>{children}</div>;
}

const Divider = () => <div className="mx-4 h-px bg-zinc-800/70" />;

export default function SettingsView({
  userIdentity,
  fitnessProfile,
  unlockedFrames,
  activeFrameId,
}: SettingsViewProps) {
  const router = useRouter();
  const settings = useSettings();

  // ── Marco de perfil equipado (Reto de Descanso) ─────────────────────────
  const [equippedFrameId, setEquippedFrameId] = useState<string | null>(activeFrameId);
  const [frameSaving, startFrameSaving] = useTransition();

  function handleEquipFrame(frameId: string | null) {
    if (frameId === equippedFrameId || frameSaving) return;
    const prev = equippedFrameId;
    setEquippedFrameId(frameId); // optimista
    startFrameSaving(async () => {
      const res = await setActiveFrame(frameId);
      if (!res.success) {
        setEquippedFrameId(prev); // revertir ante error
        return;
      }
      router.refresh(); // refresca el header (RSC) con el nuevo marco
    });
  }

  // ── Estado del perfil fitness ───────────────────────────────────────────
  const [weight, setWeight] = useState(fitnessProfile ? String(fitnessProfile.weightKg) : '');
  const [height, setHeight] = useState(fitnessProfile ? String(fitnessProfile.heightCm) : '');
  const [goal, setGoal] = useState<MainGoal>(fitnessProfile?.mainGoal ?? 'maintain');

  const [isSaving, startSaving] = useTransition();
  const [savedOk, setSavedOk] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [isRecalculating, setIsRecalculating] = useState(false);
  const [recalcError, setRecalcError] = useState<string | null>(null);

  const weightNum = parseFloat(weight);
  const heightNum = parseFloat(height);
  const validProfile =
    Number.isFinite(weightNum) && Number.isFinite(heightNum) && weightNum > 0 && heightNum > 0;

  const dirty =
    !fitnessProfile ||
    weightNum !== fitnessProfile.weightKg ||
    heightNum !== fitnessProfile.heightCm ||
    goal !== fitnessProfile.mainGoal;

  const displayName =
    fullName(userIdentity) || userIdentity.name?.trim() || userIdentity.email?.split('@')[0] || 'Atleta';
  const avatarInitial = avatarInitials(userIdentity);

  // ── Identidad (nombre, apellido, foto, ID público) ──────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [firstName, setFirstName] = useState(userIdentity.firstName ?? '');
  const [lastName, setLastName] = useState(userIdentity.lastName ?? '');
  const [avatarPreview, setAvatarPreview] = useState<string | null>(effectiveAvatar(userIdentity));
  const [pendingAvatar, setPendingAvatar] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [identityOk, setIdentityOk] = useState(false);
  const [isSavingIdentity, startSavingIdentity] = useTransition();

  const identityDirty =
    firstName.trim() !== (userIdentity.firstName ?? '') ||
    lastName.trim() !== (userIdentity.lastName ?? '') ||
    pendingAvatar !== null;

  function handlePickAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite reseleccionar el mismo archivo
    if (!file) return;
    setAvatarError(null);
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError('La imagen debe pesar menos de 2 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      setAvatarPreview(dataUrl);
      setPendingAvatar(dataUrl);
    };
    reader.onerror = () => setAvatarError('No se pudo leer la imagen. Intenta con otra.');
    reader.readAsDataURL(file);
  }

  function handleSaveIdentity() {
    setIdentityError(null);
    setIdentityOk(false);
    if (!firstName.trim() || !lastName.trim()) {
      setIdentityError('Ingresa tu nombre y apellido.');
      return;
    }
    startSavingIdentity(async () => {
      const res = await updateUserProfile({ firstName: firstName.trim(), lastName: lastName.trim() });
      if (!res.success) {
        setIdentityError(res.error ?? 'No se pudo guardar.');
        return;
      }
      if (pendingAvatar) {
        const avatarRes = await updateUserAvatar(pendingAvatar);
        if (!avatarRes.success) {
          setIdentityError(avatarRes.error ?? 'No se pudo guardar la foto.');
          return;
        }
        setPendingAvatar(null);
      }
      setIdentityOk(true);
      setTimeout(() => setIdentityOk(false), 2200);
      router.refresh(); // refresca el header (RSC) con el nuevo nombre y avatar
    });
  }

  async function handleCopyId() {
    if (userIdentity.displayId == null) return;
    try {
      await navigator.clipboard.writeText(`#${userIdentity.displayId}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // El navegador puede bloquear el portapapeles sin gesto/permiso: lo ignoramos.
    }
  }

  async function persistProfile(): Promise<boolean> {
    if (!validProfile) {
      setProfileError('Ingresa un peso y una altura válidos.');
      return false;
    }
    const res = await updateFitnessProfile({
      weightKg: weightNum,
      heightCm: heightNum,
      mainGoal: goal,
    });
    if (!res.success) {
      setProfileError(res.error ?? 'No se pudo guardar.');
      return false;
    }
    return true;
  }

  function handleSaveProfile() {
    setProfileError(null);
    setSavedOk(false);
    startSaving(async () => {
      const ok = await persistProfile();
      if (ok) {
        setSavedOk(true);
        setTimeout(() => setSavedOk(false), 2200);
      }
    });
  }

  async function handleRecalculate() {
    if (isRecalculating) return;
    setRecalcError(null);
    setProfileError(null);
    setIsRecalculating(true);

    try {
      // Persiste primero los cambios de perfil para que la IA use datos frescos.
      if (dirty) {
        const ok = await persistProfile();
        if (!ok) {
          setIsRecalculating(false);
          return;
        }
      }

      const res = await fetch('/api/recalculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: 'Actualicé mi peso, altura u objetivo en Ajustes.',
          target: 'both',
        }),
      });

      if (!res.ok) {
        setRecalcError('La IA está saturada de peso, intenta de nuevo en un momento.');
        return;
      }
      router.refresh();
    } catch {
      setRecalcError('La IA está saturada de peso, intenta de nuevo en un momento.');
    } finally {
      setIsRecalculating(false);
    }
  }

  function setHydration(next: number) {
    updateSettings({ hydrationTarget: next });
  }

  // ── Cambiar contraseña ──────────────────────────────────────────────────
  const [showPwForm, setShowPwForm] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwOk, setPwOk] = useState(false);
  const [isChangingPw, startChangingPw] = useTransition();

  function handleChangePassword() {
    setPwError(null);
    setPwOk(false);
    startChangingPw(async () => {
      const res = await changePassword({ currentPassword: currentPw, newPassword: newPw });
      if (!res.success) {
        setPwError(res.error ?? 'No se pudo cambiar la contraseña.');
        return;
      }
      setPwOk(true);
      setCurrentPw('');
      setNewPw('');
      setTimeout(() => {
        setPwOk(false);
        setShowPwForm(false);
      }, 1800);
    });
  }

  // ── Recordatorios (Web Push) ────────────────────────────────────────────
  const [notif, setNotif] = useState<PushResult | 'idle' | 'working'>('idle');

  async function handleEnableNotifications() {
    setNotif('working');
    setNotif(await enableNotifications());
  }

  const notifMessage: Record<string, string> = {
    'enabled-local': '¡Listo! Recordatorios activados en este dispositivo.',
    subscribed: '¡Listo! Te enviaremos recordatorios.',
    denied: 'Permiso denegado. Actívalo en los ajustes del navegador.',
    unsupported: 'Tu navegador no soporta notificaciones.',
    error: 'No se pudo activar. Inténtalo de nuevo.',
  };

  // ── Eliminar cuenta ─────────────────────────────────────────────────────
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDeleteAccount() {
    setDeleteError(null);
    setIsDeleting(true);
    const res = await deleteAccount();
    if (!res.success) {
      setDeleteError(res.error ?? 'No se pudo eliminar la cuenta.');
      setIsDeleting(false);
      return;
    }
    // Cuenta borrada: cerrar sesión y volver al inicio.
    await signOut({ callbackUrl: '/' });
  }

  return (
    <motion.div
      variants={container}
      initial="hidden"
      animate="show"
      className="mx-auto max-w-xl space-y-6"
    >
      {/* ── Sección 1: Identidad ─────────────────────────────────────────── */}
      <Section title="Identidad" Icon={User}>
        {/* Foto de perfil */}
        <Row className="flex items-center gap-4">
          {avatarPreview ? (
            // Avatar = data URL (subido) o URL de Google → <img> plano.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarPreview}
              alt={displayName}
              className="h-20 w-20 shrink-0 rounded-full object-cover ring-2 ring-lime-400/30"
            />
          ) : (
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-slate-800 text-2xl font-black text-lime-400">
              {avatarInitial}
            </div>
          )}
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-white">Foto de perfil</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-bold text-white transition-colors hover:border-lime-400/50 hover:text-lime-400"
            >
              <Camera size={14} />
              Cambiar foto
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePickAvatar}
              className="hidden"
            />
            {avatarError && <p className="text-xs text-rose-400">{avatarError}</p>}
          </div>
        </Row>

        <Divider />

        {/* Nombre y apellido */}
        <Row>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Nombre
              </span>
              <input
                type="text"
                value={firstName}
                maxLength={50}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Tu nombre"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950/60 px-3.5 py-2.5 text-sm font-semibold text-white outline-none transition-colors focus:border-lime-400/60"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Apellido
              </span>
              <input
                type="text"
                value={lastName}
                maxLength={50}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Tu apellido"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950/60 px-3.5 py-2.5 text-sm font-semibold text-white outline-none transition-colors focus:border-cyan-500/60"
              />
            </label>
          </div>
        </Row>

        <Divider />

        {/* ID de Training Day */}
        <Row className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <IdCard size={14} className="text-cyan-400" />
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Tu ID de Training Day
              </span>
            </div>
            <p className="mt-1 text-lg font-black tracking-wide text-white">
              #{userIdentity.displayId ?? '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyId}
            disabled={userIdentity.displayId == null}
            className="flex shrink-0 items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-bold text-white transition-colors hover:border-cyan-500/50 hover:text-cyan-400 disabled:opacity-40"
          >
            {copied ? <Check size={14} className="text-lime-400" /> : <Copy size={14} />}
            {copied ? '¡Copiado!' : 'Copiar'}
          </button>
        </Row>

        <Divider />

        {/* Guardar cambios de identidad */}
        <Row className="space-y-3">
          {identityError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-800/50 bg-rose-950/30 px-3.5 py-2.5">
              <AlertCircle size={14} className="mt-0.5 shrink-0 text-rose-400" />
              <p className="text-xs text-rose-300">{identityError}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleSaveIdentity}
            disabled={!identityDirty || isSavingIdentity}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-lime-400 px-4 py-3 text-sm font-bold text-black transition-colors hover:bg-lime-300 disabled:opacity-40"
          >
            {isSavingIdentity ? (
              <Loader2 size={15} className="animate-spin" />
            ) : identityOk ? (
              <Check size={15} />
            ) : null}
            {identityOk ? 'Guardado' : 'Guardar cambios'}
          </button>
        </Row>
      </Section>

      {/* ── Sección 2: Mi Perfil Fitness ─────────────────────────────────── */}
      <Section title="Mi Perfil Fitness" Icon={Scale}>
        {/* Cabecera de usuario */}
        <Row className="flex items-center gap-4">
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-white">{displayName}</p>
            <p className="truncate text-sm text-zinc-400">{userIdentity.email ?? 'Sin correo'}</p>
          </div>
        </Row>

        <Divider />

        {/* Peso y Altura en fila */}
        <Row>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Peso (kg)
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950/60 px-3.5 py-2.5 text-lg font-bold text-white outline-none transition-colors focus:border-lime-400/60"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Altura (cm)
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950/60 px-3.5 py-2.5 text-lg font-bold text-white outline-none transition-colors focus:border-cyan-500/60"
              />
            </label>
          </div>
        </Row>

        <Divider />

        {/* Selector de objetivo */}
        <Row>
          <span className="mb-2.5 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
            Objetivo
          </span>
          <div className="grid grid-cols-3 gap-2">
            {GOALS.map(({ id, label, Icon }) => {
              const active = goal === id;
              return (
                <motion.button
                  key={id}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setGoal(id)}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-colors ${
                    active
                      ? 'border-lime-400/50 bg-lime-400/10'
                      : 'border-zinc-800 bg-zinc-950/40 hover:border-zinc-700'
                  }`}
                >
                  <Icon size={20} className={active ? 'text-lime-400' : 'text-zinc-400'} />
                  <span
                    className={`text-[11px] font-bold leading-tight ${
                      active ? 'text-white' : 'text-zinc-400'
                    }`}
                  >
                    {label}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </Row>

        <Divider />

        {/* Acciones: Guardar + Recalcular con IA */}
        <Row className="space-y-3">
          {profileError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-800/50 bg-rose-950/30 px-3.5 py-2.5">
              <AlertCircle size={14} className="mt-0.5 shrink-0 text-rose-400" />
              <p className="text-xs text-rose-300">{profileError}</p>
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleSaveProfile}
              disabled={!dirty || isSaving || !validProfile}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-3 text-sm font-bold text-white transition-colors hover:border-zinc-500 active:scale-[0.98] disabled:opacity-40"
            >
              {isSaving ? (
                <Loader2 size={15} className="animate-spin" />
              ) : savedOk ? (
                <Check size={15} className="text-lime-400" />
              ) : null}
              {savedOk ? 'Guardado' : 'Guardar'}
            </button>
          </div>

          <motion.button
            type="button"
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.98 }}
            onClick={handleRecalculate}
            disabled={isRecalculating || !validProfile}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-lime-400 px-4 py-3.5 text-sm font-bold text-black shadow-lg shadow-lime-400/20 transition-colors hover:bg-lime-300 disabled:opacity-50"
          >
            {isRecalculating ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Recalculando tu plan…
              </>
            ) : (
              <>
                <Sparkle size={16} />
                Recalcular con IA
              </>
            )}
          </motion.button>

          {recalcError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-800/50 bg-rose-950/30 px-3.5 py-2.5">
              <AlertCircle size={14} className="mt-0.5 shrink-0 text-rose-400" />
              <p className="text-xs text-rose-300">{recalcError}</p>
            </div>
          )}
        </Row>
      </Section>

      {/* ── Sección 2: Experiencia y UI ──────────────────────────────────── */}
      <Section title="Experiencia y UI" Icon={Sparkles}>
        {/* Efectos de sonido */}
        <Row className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Volume2 size={20} className="shrink-0 text-cyan-500" />
            <div>
              <p className="text-sm font-semibold text-white">Efectos de Sonido</p>
              <p className="text-xs text-zinc-500">Preloader y sonidos de completado.</p>
            </div>
          </div>
          <Switch
            label="Efectos de sonido"
            color="cyan"
            checked={settings.soundEnabled}
            onChange={(v) => updateSettings({ soundEnabled: v })}
          />
        </Row>

        <Divider />

        {/* Animaciones neón */}
        <Row className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Sparkles size={20} className="shrink-0 text-lime-400" />
            <div>
              <p className="text-sm font-semibold text-white">Animaciones Neón</p>
              <p className="text-xs text-zinc-500">Explosión de confeti al completar el día.</p>
            </div>
          </div>
          <Switch
            label="Animaciones neón"
            color="lime"
            checked={settings.neonAnimations}
            onChange={(v) => updateSettings({ neonAnimations: v })}
          />
        </Row>

        <Divider />

        {/* Meta de hidratación */}
        <Row className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Droplets size={20} className="shrink-0 text-cyan-500" />
            <div>
              <p className="text-sm font-semibold text-white">Meta de Hidratación</p>
              <p className="text-xs text-zinc-500">Litros diarios objetivo.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => setHydration(settings.hydrationTarget - HYDRATION_STEP)}
              disabled={settings.hydrationTarget <= HYDRATION_MIN}
              aria-label="Reducir meta de hidratación"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-800 text-zinc-300 transition-colors hover:text-white disabled:opacity-40"
            >
              <Minus size={16} />
            </motion.button>
            <span className="w-16 text-center text-base font-black tabular-nums text-white">
              {settings.hydrationTarget.toFixed(2)}L
            </span>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={() => setHydration(settings.hydrationTarget + HYDRATION_STEP)}
              disabled={settings.hydrationTarget >= HYDRATION_MAX}
              aria-label="Aumentar meta de hidratación"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500 text-black transition-colors hover:bg-cyan-400 disabled:opacity-40"
            >
              <Plus size={16} />
            </motion.button>
          </div>
        </Row>

        <Divider />

        {/* Recordatorios (notificaciones) */}
        <Row className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Bell size={20} className="shrink-0 text-lime-400" />
            <div>
              <p className="text-sm font-semibold text-white">Recordatorios</p>
              <p className="text-xs text-zinc-500">
                {notif !== 'idle' && notif !== 'working'
                  ? notifMessage[notif] ?? 'Recordatorios para reforzar tu racha.'
                  : 'Recibe avisos para no romper tu racha.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleEnableNotifications}
            disabled={notif === 'working' || notif === 'subscribed' || notif === 'enabled-local'}
            className="shrink-0 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-bold text-white transition-colors hover:border-lime-400/50 hover:text-lime-400 disabled:opacity-50"
          >
            {notif === 'working'
              ? 'Activando…'
              : notif === 'subscribed' || notif === 'enabled-local'
                ? 'Activado'
                : 'Activar'}
          </button>
        </Row>
      </Section>

      {/* ── Sección: Marcos de Perfil ────────────────────────────────────── */}
      <Section title="Marcos de Perfil" Icon={Palette}>
        <Row>
          {unlockedFrames.length === 0 ? (
            <p className="text-sm leading-relaxed text-zinc-400">
              Completa retos de recuperación en tus días de descanso para desbloquear marcos.
            </p>
          ) : (
            <>
              <p className="mb-3 text-xs text-zinc-500">Toca un marco para equiparlo en tu avatar.</p>
              <div className="flex flex-wrap gap-4">
                {/* Opción: sin marco */}
                <button
                  type="button"
                  onClick={() => handleEquipFrame(null)}
                  disabled={frameSaving}
                  aria-pressed={equippedFrameId === null}
                  aria-label="Sin marco"
                  className="flex flex-col items-center gap-1.5 disabled:opacity-60"
                >
                  <div
                    className={`rounded-full p-[2px] transition-shadow ${
                      equippedFrameId === null ? 'ring-2 ring-lime-400' : 'ring-1 ring-zinc-700'
                    }`}
                  >
                    <FramePreview avatar={avatarPreview} initials={avatarInitial} />
                  </div>
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-zinc-400">
                    {equippedFrameId === null && <Check size={11} className="text-lime-400" />}
                    Sin marco
                  </span>
                </button>

                {unlockedFrames.map((frame) => {
                  const active = equippedFrameId === frame.id;
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      onClick={() => handleEquipFrame(frame.id)}
                      disabled={frameSaving}
                      aria-pressed={active}
                      aria-label={`Equipar ${frame.name}`}
                      className="flex flex-col items-center gap-1.5 disabled:opacity-60"
                    >
                      <div
                        className={`rounded-full transition-shadow ${
                          active ? 'ring-2 ring-lime-400 ring-offset-2 ring-offset-zinc-900' : ''
                        }`}
                      >
                        <AvatarFrame gradientClasses={frame.gradientClasses}>
                          <FramePreview avatar={avatarPreview} initials={avatarInitial} />
                        </AvatarFrame>
                      </div>
                      <span className="flex max-w-[72px] items-center gap-1 truncate text-[10px] font-semibold text-zinc-400">
                        {active && <Check size={11} className="shrink-0 text-lime-400" />}
                        {frame.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </Row>
      </Section>

      {/* ── Sección 3: Cuenta y Soporte ──────────────────────────────────── */}
      <Section title="Cuenta y Soporte" Icon={Info}>
        {/* Cambiar contraseña (solo cuentas con contraseña, no Google) */}
        {userIdentity.hasPassword && (
          <>
            <Row>
              {!showPwForm ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowPwForm(true);
                    setPwError(null);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-1 py-1 text-slate-200 transition-colors hover:text-white"
                >
                  <KeyRound size={20} className="shrink-0 text-lime-400" />
                  <span className="text-sm font-bold">Cambiar contraseña</span>
                </button>
              ) : (
                <div className="space-y-3">
                  <input
                    type="password"
                    autoComplete="current-password"
                    placeholder="Contraseña actual"
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950/60 px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-lime-400/60"
                  />
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder={`Nueva contraseña (mín. ${PASSWORD_MIN}, con letras y números)`}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950/60 px-3.5 py-2.5 text-sm text-white outline-none transition-colors focus:border-lime-400/60"
                  />
                  {pwError && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-800/50 bg-rose-950/30 px-3.5 py-2.5">
                      <AlertCircle size={14} className="mt-0.5 shrink-0 text-rose-400" />
                      <p className="text-xs text-rose-300">{pwError}</p>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPwForm(false);
                        setPwError(null);
                        setCurrentPw('');
                        setNewPw('');
                      }}
                      disabled={isChangingPw}
                      className="flex-1 rounded-xl border border-zinc-700 bg-zinc-800 py-2.5 text-sm font-bold text-zinc-300 transition-colors hover:text-white disabled:opacity-40"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleChangePassword}
                      disabled={isChangingPw || !currentPw || !newPw}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-lime-400 py-2.5 text-sm font-bold text-black transition-colors hover:bg-lime-300 disabled:opacity-40"
                    >
                      {isChangingPw ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : pwOk ? (
                        <Check size={15} />
                      ) : null}
                      {pwOk ? 'Actualizada' : 'Guardar'}
                    </button>
                  </div>
                </div>
              )}
            </Row>
            <Divider />
          </>
        )}

        {/* Exportar mis datos */}
        <Row>
          <a
            href="/api/account/export"
            download
            className="flex w-full items-center gap-3 rounded-xl px-1 py-1 text-slate-200 transition-colors hover:text-white"
          >
            <Download size={20} className="shrink-0 text-cyan-400" />
            <span className="text-sm font-bold">Exportar mis datos (JSON)</span>
          </a>
        </Row>

        <Divider />

        {/* Cerrar sesión */}
        <Row>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/' })}
            className="flex w-full items-center gap-3 rounded-xl px-1 py-1 text-rose-400 transition-colors hover:bg-rose-500/10"
          >
            <LogOut size={20} className="shrink-0" />
            <span className="text-sm font-bold">Cerrar Sesión</span>
          </button>
        </Row>

        <Divider />

        {/* Zona de peligro: eliminar cuenta */}
        <Row>
          {!showDeleteConfirm ? (
            <button
              type="button"
              onClick={() => {
                setShowDeleteConfirm(true);
                setDeleteError(null);
              }}
              className="flex w-full items-center gap-3 rounded-xl px-1 py-1 text-rose-400 transition-colors hover:text-rose-300"
            >
              <Trash2 size={20} className="shrink-0" />
              <span className="text-sm font-bold">Eliminar mi cuenta</span>
            </button>
          ) : (
            <div className="space-y-3 rounded-xl border border-rose-800/50 bg-rose-950/20 p-3.5">
              <p className="text-sm font-bold text-rose-300">¿Eliminar tu cuenta?</p>
              <p className="text-xs leading-relaxed text-rose-200/80">
                Esta acción es <strong>permanente</strong>. Se borrarán tu perfil, planes,
                registros e historial de peso. No se puede deshacer.
              </p>
              {deleteError && <p className="text-xs text-rose-300">{deleteError}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  disabled={isDeleting}
                  className="flex-1 rounded-xl border border-zinc-700 bg-zinc-800 py-2.5 text-sm font-bold text-zinc-300 transition-colors hover:text-white disabled:opacity-40"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  disabled={isDeleting}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500 py-2.5 text-sm font-bold text-white transition-colors hover:bg-rose-400 disabled:opacity-40"
                >
                  {isDeleting ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                  Sí, eliminar
                </button>
              </div>
            </div>
          )}
        </Row>
      </Section>

      {/* Disclaimer de IA */}
      <div className="flex items-start gap-2.5 px-2 pb-2">
        <Info size={14} className="mt-0.5 shrink-0 text-zinc-600" />
        <p className="text-xs leading-relaxed text-zinc-500">
          Los planes de entrenamiento y nutrición son generados con asistencia de inteligencia
          artificial y tienen fines informativos. No sustituyen el consejo de un médico,
          nutriólogo o entrenador certificado. Consulta a un especialista antes de iniciar
          cualquier programa, especialmente si tienes condiciones médicas preexistentes.
        </p>
      </div>
    </motion.div>
  );
}
