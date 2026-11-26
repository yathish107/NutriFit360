
import { apiRequest } from "./api";

export interface BackendWorkout {
  id: number;
  client_id: string;
  user_id: number;
  name: string;
  category: string;
  duration: number;
  calories: number;
  workout_date: string;
  completed_at: string;
}

export interface WorkoutSyncData {
  client_id: string;
  name: string;
  category: string;
  duration: number;
  calories: number;
  workout_date: string;
  completed_at: string;
}

export interface WorkoutSummary {
  workout_count: number;
  total_duration: number;
  total_calories: number;
}

export function fetchWorkoutsForDate(date: string) {
  return apiRequest<BackendWorkout[]>(
    `/api/workouts/?workout_date=${encodeURIComponent(date)}`
  );
}

export function syncWorkout(data: WorkoutSyncData) {
  return apiRequest<BackendWorkout>("/api/workouts/sync", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function updateWorkout(clientId: string, data: WorkoutSyncData) {
  return apiRequest<BackendWorkout>(
    `/api/workouts/${encodeURIComponent(clientId)}`,
    {
      method: "PUT",
      body: JSON.stringify(data),
    }
  );
}

export function deleteWorkout(clientId: string) {
  return apiRequest<{ message: string }>(
    `/api/workouts/${encodeURIComponent(clientId)}`,
    { method: "DELETE" }
  );
}

export function fetchWorkoutSummary(date: string) {
  return apiRequest<WorkoutSummary>(
    `/api/workouts/summary?workout_date=${encodeURIComponent(date)}`
  );
}
