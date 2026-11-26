import { apiRequest } from "./api";
import type { AIWorkoutPlan, WorkoutLocation } from "./aiWorkoutApi";

interface BackendAIWorkoutPlan {
  id: number;
  client_id: string;
  title: string;
  workout_mode: WorkoutLocation;
  plan_days: number;
  plan_data: AIWorkoutPlan;
  completed_exercises: string[];
  created_at: string;
  updated_at: string;
}

interface SaveAIWorkoutPlanRequest {
  client_id: string;
  title: string;
  workout_mode: WorkoutLocation;
  plan_days: number;
  plan_data: AIWorkoutPlan;
  completed_exercises: string[];
}

export interface SavedAIWorkoutPlan {
  id: string;
  createdAt: string;
  plan: AIWorkoutPlan;
  completedExercises: string[];
}

function mapBackendPlan(item: BackendAIWorkoutPlan): SavedAIWorkoutPlan {
  return {
    id: item.client_id,
    createdAt: item.created_at,
    plan: item.plan_data,
    completedExercises: Array.isArray(item.completed_exercises)
      ? item.completed_exercises
      : [],
  };
}

export async function loadSavedAIWorkoutPlans(): Promise<SavedAIWorkoutPlan[]> {
  const response = await apiRequest<BackendAIWorkoutPlan[]>(
    "/api/ai/workout-plans/",
    { method: "GET" }
  );
  if (!Array.isArray(response)) {
    throw new Error("The server returned an invalid saved workout plan list.");
  }
  return response.map(mapBackendPlan);
}

export async function saveAIWorkoutPlan(
  plan: AIWorkoutPlan
): Promise<SavedAIWorkoutPlan> {
  const clientId = `ai-plan-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const payload: SaveAIWorkoutPlanRequest = {
    client_id: clientId,
    title: plan.goal?.trim() || "My AI Workout Plan",
    workout_mode:
      plan.location === "home" || plan.location === "both" ? plan.location : "gym",
    plan_days: plan.days.length,
    plan_data: plan,
    completed_exercises: [],
  };

  const response = await apiRequest<BackendAIWorkoutPlan>(
    "/api/ai/workout-plans/",
    { method: "POST", body: JSON.stringify(payload) }
  );
  return mapBackendPlan(response);
}

/** Mark an exercise complete once. Completion cannot be toggled off. */
export async function markAIWorkoutExerciseCompleted(
  planId: string,
  exerciseKey: string
): Promise<SavedAIWorkoutPlan> {
  const plans = await loadSavedAIWorkoutPlans();
  const current = plans.find((item) => item.id === planId);
  if (!current) throw new Error("The saved workout plan could not be found.");

  if (current.completedExercises.includes(exerciseKey)) return current;

  const response = await apiRequest<BackendAIWorkoutPlan>(
    `/api/ai/workout-plans/${encodeURIComponent(planId)}/progress`,
    {
      method: "PUT",
      body: JSON.stringify({
        completed_exercises: [...current.completedExercises, exerciseKey],
      }),
    }
  );
  return mapBackendPlan(response);
}

export async function deleteAIWorkoutPlan(planId: string): Promise<void> {
  await apiRequest<{ message: string }>(
    `/api/ai/workout-plans/${encodeURIComponent(planId)}`,
    { method: "DELETE" }
  );
}
