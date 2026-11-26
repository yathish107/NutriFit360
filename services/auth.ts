
import { apiRequest, saveToken, deleteToken } from "./api";

interface AuthUser {
  id: number;
  username: string;
  email: string;
  is_active: boolean;
}

interface LoginResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

interface RegisterData {
  username: string;
  email: string;
  password: string;
}

export async function registerUser(data: RegisterData) {
  return apiRequest<AuthUser>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function loginUser(email: string, password: string) {
  // Remove any previous session before starting a new login.
  await deleteToken();

  const result = await apiRequest<LoginResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  if (!result.access_token) {
    throw new Error("Login succeeded without an access token.");
  }

  await saveToken(result.access_token);

  return result.user;
}

export async function logoutUser() {
  await deleteToken();
}
