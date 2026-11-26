
export type MealType = "Breakfast" | "Lunch" | "Dinner" | "Snacks";

export interface Meal {
  id: string;
  name: string;
  type: MealType;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

export interface WorkoutRecord {
  id: string;
  name: string;
  category: string;
  duration: number;
  calories: number;
  date: string;
  completedAt: string;
}

export interface UserProfile {
  name: string;
  email: string;
  age: string;
  height: string;
  weight: string;
  gender: string;
  fitnessLevel: string;
  fitnessGoal: string;
  fitnessType: string;
  diabetes: string;
  hypertension: string;
  notifications: boolean;
  workoutReminders: boolean;
  mealReminders: boolean;
  hydrationReminders: boolean;
  darkMode: boolean;
}

export interface AppData {
  mealsByDate: Record<string, Meal[]>;
  workouts: WorkoutRecord[];
  profile: UserProfile;
}
