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

export interface MealItem {
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type DietDay = Record<MealSlot, MealItem>;

export interface DailyLogData {
  workout_completed: boolean;
  meals_completed: number;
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
  image: string | null;
  /** true si la cuenta tiene contraseña (credenciales); false si es solo Google. */
  hasPassword: boolean;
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
