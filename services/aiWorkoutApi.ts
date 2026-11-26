
import { apiRequest } from "./api";

export type WorkoutLocation = "gym" | "home" | "both";

export interface AIWorkoutExercise {
  name: string;
  sets: number;
  reps: string;
  duration_minutes?: number;
  rest_seconds?: number;
  equipment?: string;
  instructions: string[];
  youtube_url?: string;
  home_alternative?: string;
}

export interface AIWorkoutDay {
  day: number;
  weekday?: string;
  focus: string;
  duration_minutes?: number;
  daily_target_minutes?: number;
  is_rest_day?: boolean;
  exercises: AIWorkoutExercise[];
}

export interface WorkoutProfileSnapshot {
  age?: number | null;
  gender?: string | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  bmi?: number | null;
  fitness_goal?: string | null;
  fitness_level?: string | null;
  fitness_type?: string | null;
  diabetes?: boolean | string | null;
  hypertension?: boolean | string | null;
}

export interface AIWorkoutWeeklyLock {
  week_start?: string;
  week_end?: string;
  profile_snapshot?: WorkoutProfileSnapshot;
  profile_changed?: boolean;
}

export interface AIWorkoutPlan {
  goal?: string;
  level?: string;
  location?: string;

  days: AIWorkoutDay[];

  recommendations?: string[];
  safety_notes?: string[];

  weekly_lock?: AIWorkoutWeeklyLock;

  // Additional generation metadata
  already_locked?: boolean;
  profile_changed?: boolean;
  profile_used?: WorkoutProfileSnapshot;
  current_profile?: WorkoutProfileSnapshot;
  daily_duration_target?: number;
}

interface AIWorkoutResponse {
  success: boolean;
  plan: AIWorkoutPlan;

  already_locked?: boolean;
  profile_changed?: boolean;
  profile_used?: WorkoutProfileSnapshot;
  current_profile?: WorkoutProfileSnapshot;
  daily_duration_target?: number;
}

export interface GenerateAIWorkoutRequest {
  days: number;
  workout_location: WorkoutLocation;
}

export async function generateAIWorkoutPlan(
  request: GenerateAIWorkoutRequest
): Promise<AIWorkoutPlan> {
  const response = await apiRequest<AIWorkoutResponse>(
    "/api/ai/workout-plan",
    {
      method: "POST",
      body: JSON.stringify(request),
    }
  );

  if (
    !response?.success ||
    !response.plan ||
    !Array.isArray(response.plan.days)
  ) {
    throw new Error("The AI service returned an invalid workout plan.");
  }

  const profileChanged = response.profile_changed ?? false;

  return {
    ...response.plan,

    already_locked: response.already_locked ?? false,
    profile_changed: profileChanged,
    profile_used: response.profile_used,
    current_profile: response.current_profile,
    daily_duration_target: response.daily_duration_target,

    weekly_lock: {
      ...response.plan.weekly_lock,
      profile_changed:
        response.plan.weekly_lock?.profile_changed ?? profileChanged,
    },
  };
}
