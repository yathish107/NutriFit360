
import { apiRequest } from "./api";

export interface BackendProgressDay {
  date: string;
  meal_count: number;
  calories_consumed: number;
  workout_count: number;
  exercise_minutes: number;
  calories_burned: number;
}

export interface BackendProgressSummary {
  start_date: string;
  end_date: string;
  days: BackendProgressDay[];
  total_meals: number;
  total_calories_consumed: number;
  total_workouts: number;
  total_exercise_minutes: number;
  total_calories_burned: number;
}

export interface BackendProgressMeal {
  id: number;
  client_id: string;
  name: string;
  type: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  meal_date: string;
}

export interface BackendProgressWorkout {
  id: number;
  client_id: string;
  name: string;
  category: string;
  duration: number;
  calories: number;
  workout_date: string;
  completed_at: string;
}

export function fetchProgressSummary(
  startDate: string,
  endDate: string
) {
  return apiRequest<BackendProgressSummary>(
    `/api/progress/summary?start_date=${startDate}&end_date=${endDate}`
  );
}

export function fetchAllProgressMeals(startDate: string, endDate: string) {
  const dates: string[] = [];
  const current = new Date(`${startDate}T00:00:00`);

  const end = new Date(`${endDate}T00:00:00`);

  while (current <= end) {
    const year = current.getFullYear();
    const month = String(current.getMonth() + 1).padStart(2, "0");
    const day = String(current.getDate()).padStart(2, "0");

    dates.push(`${year}-${month}-${day}`);
    current.setDate(current.getDate() + 1);
  }

  return Promise.all(
    dates.map((date) =>
      apiRequest<BackendProgressMeal[]>(
        `/api/meals/?meal_date=${date}`
      )
    )
  ).then((results) => results.flat());
}

export function fetchAllProgressWorkouts() {
  return apiRequest<BackendProgressWorkout[]>("/api/workouts/");
}
