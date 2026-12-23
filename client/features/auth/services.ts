import { ApiError, apiFetch, beginLogout } from "@/shared/lib/api";
import type { Credentials, Registration, User } from "./types";

export async function fetchMe(): Promise<User | null> {
  try {
    return await apiFetch<User>("/api/auth/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function login(credentials: Credentials): Promise<User> {
  return apiFetch<User>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });
}

export function register(registration: Registration): Promise<User> {
  return apiFetch<User>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(registration),
  });
}

export async function logout(): Promise<void> {
  beginLogout();
  await apiFetch("/api/auth/logout", { method: "POST" });
}
