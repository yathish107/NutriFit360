import { apiRequest } from "./api";

export type FoodPreference = "vegetarian" | "non_vegetarian";

export interface AIDietMeal {
  name: string;
  type: string;
  dietary_type: FoodPreference;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  description?: string;
  youtube_url: string;
}

export interface AIDietDay {
  day: number;
  meals: AIDietMeal[];
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fats: number;
  daily_targets: NutritionTargets;
}

export interface NutritionTargets {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

export interface AIDietPlan {
  days: AIDietDay[];
  recommendations: string[];
  health_notes: string[];
  food_preference?: FoodPreference;
}

export interface AIDietProfile {
  age?: number | null;
  gender?: string | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  bmi: number | null;
  bmi_category: string;
  fitness_goal?: string | null;
  fitness_level?: string | null;
  activity_type?: string | null;
  diabetes?: string | null;
  hypertension?: string | null;
  daily_targets?: NutritionTargets;
  food_preference?: FoodPreference;
}

export interface AIDietPlanResponse {
  success: boolean;
  has_active_plan?: boolean;
  already_active: boolean;
  locked: boolean;
  start_date: string;
  end_date: string;
  next_generation_date: string;
  food_preference: FoodPreference;
  daily_targets: NutritionTargets;
  consumed_today: NutritionTargets;
  remaining_today: NutritionTargets;
  profile_used: AIDietProfile;
  plan: AIDietPlan;
}

export interface CurrentAIDietPlanResponse {
  success: boolean;
  has_active_plan: boolean;
  locked: boolean;
  already_active?: boolean;
  start_date?: string;
  end_date?: string;
  next_generation_date?: string;
  food_preference?: FoodPreference;
  daily_targets?: NutritionTargets;
  consumed_today?: NutritionTargets;
  remaining_today?: NutritionTargets;
  profile_used?: AIDietProfile;
  plan: AIDietPlan | null;
}

export interface PersonalizedRecipe {
  name: string;
  dietary_type: FoodPreference;
  description: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  youtube_url: string;
}

export interface PersonalizedRecipeRecommendationsResponse {
  success: boolean;
  recommendations: PersonalizedRecipe[];
  based_on?: {
    profile?: boolean;
    meal_history_count?: number;
    meal_history_days?: number;
    food_preference?: FoodPreference;
  };
}

export async function generateAIDietPlan(
  foodPreference: FoodPreference = "vegetarian"
): Promise<AIDietPlanResponse> {
  const response = await apiRequest<AIDietPlanResponse>(
    "/api/ai/diet-plan",
    {
      method: "POST",
      body: JSON.stringify({
        days: 7,
        food_preference: foodPreference,
      }),
    }
  );

  if (
    !response?.success ||
    !response.plan ||
    !Array.isArray(response.plan.days) ||
    response.plan.days.length !== 7
  ) {
    throw new Error("The AI returned an invalid seven-day diet plan.");
  }

  return response;
}

export async function getCurrentAIDietPlan(): Promise<CurrentAIDietPlanResponse> {
  const response = await apiRequest<CurrentAIDietPlanResponse>(
    "/api/ai/diet-plan/current",
    { method: "GET" }
  );

  if (!response?.success) {
    throw new Error("Unable to retrieve your current diet plan.");
  }

  if (
    response.has_active_plan &&
    (!response.plan ||
      !Array.isArray(response.plan.days) ||
      response.plan.days.length !== 7)
  ) {
    throw new Error("The saved diet plan is invalid.");
  }

  return response;
}

export async function getPersonalizedRecipeRecommendations(): Promise<PersonalizedRecipeRecommendationsResponse> {
  const response = await apiRequest<PersonalizedRecipeRecommendationsResponse>(
    "/api/ai/diet-recommendations",
    { method: "GET" }
  );

  if (!response?.success || !Array.isArray(response.recommendations)) {
    throw new Error("Unable to load personalized recipe recommendations.");
  }

  return response;
}

export async function confirmAIDietPlan(): Promise<AIDietPlanResponse> {
  const response = await apiRequest<AIDietPlanResponse>(
    "/api/ai/diet-plan/confirm",
    { method: "POST" }
  );

  if (
    !response?.success ||
    !response.plan ||
    !Array.isArray(response.plan.days) ||
    response.plan.days.length !== 7
  ) {
    throw new Error("Unable to confirm your AI diet plan.");
  }

  return response;
}
