export type Gender = "male" | "female" | "other";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type TrainingLocation = "home" | "gym";
export type MainGoal = "lose_weight" | "gain_muscle" | "maintain" | "endurance";

export interface UserProfile {
  id: string;
  userId: string;
  age: number;
  gender: Gender;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  trainingLocation: TrainingLocation;
  weeklyTimeHours: number;
  mainGoal: MainGoal;
  dietaryPreferences: string[];
  medicalRestrictions: string | null;
}

export interface DailyLog {
  id: string;
  userId: string;
  logDate: string;
  workoutCompleted: boolean;
  mealsCompleted: number;
  waterGlasses: number;
}

export interface WeightLog {
  id: string;
  userId: string;
  recordedDate: string;
  weightKg: number;
}
