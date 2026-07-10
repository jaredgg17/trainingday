export interface Exercise {
  name: string;
  sets: number;
  reps: string;
  rest_seconds: number;
  notes?: string;
}

export interface WorkoutDay {
  name: string;
  focus: string;
  duration_minutes: number;
  exercises: Exercise[];
}

export interface MealIngredient {
  name: string;
  quantity: string; // ej. "180g", "1 pieza", "250ml"
}

export interface MealItem {
  name: string; // descripción legible del platillo (uso en UI sin cambios)
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  /** Desglose estructurado de ingredientes: fuente de verdad para la lista de súper. */
  ingredients: MealIngredient[];
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type DietDay = Record<MealSlot, MealItem>;

export interface DailyLogData {
  workout_completed: boolean;
  meals_completed: number;
  /** Slots de comida realmente marcados hoy (fuente de verdad; `meals_completed` es el conteo derivado). */
  completed_meals: MealSlot[];
  water_liters: number;
  completed_exercises: boolean[];
  missing_exercises_reason: string | null;
}

export interface ShoppingListItem {
  ingredient: string;
  quantity: string;
  category: string;
  checked: boolean;
}

export interface WeightLogPoint {
  date: string;
  weight: number;
}

export interface PlanHistoryItem {
  id: string;
  weekStartDate: string;
  weekEndDate: string | null;
  isActive: boolean;
  justificacionProgreso: string | null;
}

export type MainGoal = 'lose_weight' | 'gain_muscle' | 'maintain' | 'endurance';

export interface UserIdentity {
  name: string | null;
  email: string | null;
  /** Foto original de Google (columna users.image). Fallback del avatar. */
  image: string | null;
  /** true si la cuenta tiene contraseña (credenciales); false si es solo Google. */
  hasPassword: boolean;
  // Identidad de usuario (migración 0008)
  firstName: string | null;
  lastName: string | null;
  /** ID público único de 6 dígitos. Se muestra como #483921. */
  displayId: number | null;
  /** Foto subida por el usuario (data URL base64). Tiene prioridad sobre `image`. */
  avatarUrl: string | null;
}

export interface FitnessProfile {
  weightKg: number;
  heightCm: number;
  mainGoal: MainGoal;
}

export interface FullDietData {
  daily_calories: number;
  macros: { protein_g: number; carbs_g: number; fat_g: number };
  days: Record<string, DietDay>;
}

export interface PlanDetail {
  routineData: Record<string, WorkoutDay>;
  dietData: FullDietData;
  shoppingList: ShoppingListItem[];
  justificacionProgreso: string | null;
  weekStartDate: string;
}

// ----------------------------------------------------------------------------
// Aperitivos (macros + catálogo colaborativo de productos)
// ----------------------------------------------------------------------------

/** Totales de macros de un día (consumidos u objetivo). */
export interface MacroTotals {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** Producto del catálogo compartido. Nutrientes SIEMPRE por 100 g. */
export interface FoodProduct {
  id: string;
  barcode: string;
  name: string;
  brand: string | null;
  serving_size_g: number | null;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source: 'off' | 'user';
  verified: boolean;
}

/** Registro de consumo de un aperitivo (nutrientes ya calculados para la cantidad). */
export interface FoodLog {
  id: string;
  productId: string | null;
  name: string;
  quantityG: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** Resultado del lookup por código de barras: producto encontrado o no. */
export type FoodLookupResult =
  | { found: true; product: FoodProduct }
  | { found: false };

// ----------------------------------------------------------------------------
// Fase 2 — Progresión de cargas
// ----------------------------------------------------------------------------

export interface ExerciseWeightLog {
  exerciseName: string;
  weightKg: number | null;
  repsAchieved: number;
  setsCompleted: number;
  logDate: string;
}

export interface ExerciseRecommendation {
  exerciseName: string;
  recommendedWeightKg: number | null;
  recommendedReps: number;
  lastWeightKg: number | null;
  lastRepsAchieved: number;
  isProgressionWeek: boolean; // true si debe subir carga esta sesión
}

// ----------------------------------------------------------------------------
// Fase 2 — Contrato semanal
// ----------------------------------------------------------------------------

export type ContractGoalType = 'train_days' | 'water_streak' | 'meals_streak';

export interface WeeklyContract {
  id: string;
  weekStartDate: string; // lunes de la semana
  goalType: ContractGoalType;
  goalValue: number;
  isCompleted: boolean;
  currentProgress: number; // calculado en runtime, no guardado
  evaluatedAt: string | null;
}

/** Estado de un día concreto frente al objetivo del contrato. */
export interface ContractDay {
  key: string;   // 'lunes' … 'domingo'
  label: string; // 'Lun' … 'Dom'
  achieved: boolean;
  isFuture: boolean;
}

/** Datos del contrato listos para el widget (contrato + desglose por día). */
export interface WeeklyContractView {
  contract: WeeklyContract | null;
  days: ContractDay[];
}

// ----------------------------------------------------------------------------
// Fase 4A — Liga social (amigos, reacciones, amuletos de racha)
// ----------------------------------------------------------------------------

/** Emojis permitidos como reacción rápida entre amigos. */
export type LeagueEmoji = '🔥' | '💪' | '⚡';

/** Amigo aceptado con su estado del día, listo para el feed de la Liga. */
export interface Friend {
  userId: string;
  friendshipId: string;
  name: string;
  avatar: string | null;
  displayId: number | null;
  /** Racha actual (incluye días con amuleto aplicado). */
  streak: number;
  /** Focus de su rutina de hoy (p. ej. "Pectorales"); null si no tiene plan. */
  todayFocus: string | null;
  /** true si hoy es su día de descanso. */
  isRestDay: boolean;
  /** true si ya completó el entrenamiento de hoy. */
  trainedToday: boolean;
  /** Emojis que YO ya le mandé hoy (para deshabilitar esos botones). */
  reactionsSentToday: LeagueEmoji[];
}

/** Solicitud de amistad entrante pendiente de responder. */
export interface FriendRequest {
  friendshipId: string;
  fromName: string;
  fromAvatar: string | null;
  fromDisplayId: number | null;
  createdAt: string; // ISO
}

/** Reacción recibida de un amigo (inyección de energía). */
export interface FriendReaction {
  id: string;
  fromName: string;
  emoji: LeagueEmoji;
}

/** Datos de la tab Liga cargados en el RSC del dashboard. */
export interface LeagueData {
  friends: Friend[];
  pendingRequests: FriendRequest[];
  reactionsToday: FriendReaction[];
  /** Amuletos de racha disponibles del usuario. */
  freezeQuantity: number;
  /** true si hoy ya hay actividad real (el amuleto no tendría sentido). */
  hasActivityToday: boolean;
  /** true si hoy ya se aplicó un amuleto. */
  freezeAppliedToday: boolean;
}

// ----------------------------------------------------------------------------
// Fase 4B — Clasificación semanal (XP)
// ----------------------------------------------------------------------------

/**
 * Tipos de evento que otorgan XP durante la semana.
 * `chest_bonus` (Reto de Descanso): XP pequeño (3-5) del cofre de recuperación —
 * cuenta para la liga pero es demasiado bajo para decidir un empate por sí solo.
 */
export type XpEventType = 'workout' | 'macros' | 'water' | 'streak_bonus' | 'chest_bonus';

/** Fila de la tabla de clasificación semanal (yo + amigos aceptados). */
export interface LeagueStanding {
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** XP acumulado esta semana (lunes 00:00 → domingo 23:59). */
  weeklyXp: number;
  isCurrentUser: boolean;
}

/** Una acción concreta que todavía otorga XP hoy (o el bonus de racha). */
export interface TopActionItem {
  type: XpEventType;
  /** Texto legible: "Completa tu entrenamiento de hoy". */
  label: string;
  xpAmount: number;
}

/** Guía "cómo llegar/mantenerte en el Top 1" derivada de la clasificación. */
export interface TopGuidance {
  /** Posición actual en la liga (1 = primer lugar). */
  myRank: number;
  myWeeklyXp: number;
  /** Nombre del líder; null si ya soy el líder. */
  leaderName: string | null;
  /** XP que me falta para superar al líder; 0 si ya soy #1. */
  xpToTakeLead: number;
  /** Solo si soy #1: ventaja sobre el 2º lugar (null si estoy solo). */
  marginOverSecond: number | null;
  /** Tipos de XP que TODAVÍA no gané hoy, en orden de XP_RULES. */
  pendingToday: TopActionItem[];
}

// ----------------------------------------------------------------------------
// Reto de Descanso — recuperación activa, cofre y marcos de perfil
// ----------------------------------------------------------------------------

/** Marco de perfil cosmético (borde de avatar con gradiente). */
export interface ProfileFrame {
  id: string;
  frameKey: string;
  name: string;
  /** Clases Tailwind del gradiente, ej. "from-lime-400 via-orange-400 to-lime-300". */
  gradientClasses: string;
  rarity: 'common' | 'rare' | 'epic';
}

/** Resultado de abrir el cofre de descanso (o el resultado ya guardado hoy). */
export interface ChestReward {
  type: 'none' | 'xp' | 'streak_freeze' | 'frame';
  /** Solo si type === 'xp': XP extra ganado (3-5). */
  xpAmount?: number;
  /** Solo si type === 'frame': el marco recién desbloqueado. */
  frame?: ProfileFrame;
}

/** Estado del reto de recuperación de HOY (recalculado server-side). */
export interface RecoveryStatus {
  /** true si hoy es día de descanso real en la rutina activa. */
  isRestDay: boolean;
  /** true si el usuario ya completó el reto de recuperación hoy. */
  challengeCompletedToday: boolean;
  /** true si el reto está completo y el cofre aún no se ha abierto hoy. */
  chestAvailableToday: boolean;
  /** Resultado del cofre si ya se abrió hoy (para no perderlo al recargar). */
  chestResultToday: ChestReward | null;
}

export interface DashboardData {
  todayKey: string;
  todayWorkout: WorkoutDay | null;
  todayDiet: DietDay | null;
  dailyCalories: number;
  macros: { protein_g: number; carbs_g: number; fat_g: number } | null;
  dailyLog: DailyLogData;
  hasPlan: boolean;
  userEmail: string | null;
  dietId: string | null;
  shoppingList: ShoppingListItem[];
  weightLogs: WeightLogPoint[];
  justificacionProgreso: string | null;
  planHistory: PlanHistoryItem[];
}
