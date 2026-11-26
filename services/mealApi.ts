
import { apiRequest } from "./api";

export interface BackendMeal {
  id: number;
  client_id: string;
  user_id: number;
  name: string;
  type: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  meal_date: string;
}

export interface MealSyncData {
  client_id: string;
  name: string;
  type: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  meal_date: string;
}

export interface MealSummary {
  meal_date: string;
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fats: number;
  meal_count: number;
}

export function fetchMealsForDate(date: string) {
  return apiRequest<BackendMeal[]>(
    `/api/meals/?meal_date=${encodeURIComponent(date)}`
  );
}

export function syncMeal(data: MealSyncData) {
  return apiRequest<BackendMeal>("/api/meals/sync", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function deleteMeal(clientId: string) {
  return apiRequest<void>(
    `/api/meals/${encodeURIComponent(clientId)}`,
    { method: "DELETE" }
  );
}

export function fetchMealSummary(date: string) {
  return apiRequest<MealSummary>(
    `/api/meals/summary?meal_date=${encodeURIComponent(date)}`
  );
}
