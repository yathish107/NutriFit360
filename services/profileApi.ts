
import { apiRequest } from "./api";

export interface BackendProfile {
  id: number;
  user_id: number;
  name: string | null;
  age: number | null;
  gender: string | null;
  height: number | null;
  weight: number | null;
  fitness_goal: string | null;
  fitness_level: string | null;
  activity_type: string | null;
  diabetes: string | null;
  hypertension: string | null;
}

export interface ProfileUpdateData {
  name?: string;
  age?: number;
  gender?: string;
  height?: number;
  weight?: number;
  fitness_goal?: string;
  fitness_level?: string;
  activity_type?: string;
  diabetes?: string;
  hypertension?: string;
}

export function fetchMyProfile() {
  return apiRequest<BackendProfile>("/api/profile/me");
}

export function updateMyProfile(data: ProfileUpdateData) {
  return apiRequest<BackendProfile>("/api/profile/me", {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export interface BackendUser {
  id: number;
  username: string;
  email: string;
  is_active: boolean;
}

export function fetchMyAccount() {
  return apiRequest<BackendUser>("/api/auth/me");
}
