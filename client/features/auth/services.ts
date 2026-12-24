import { ApiError, apiFetch, beginLogout } from "@/shared/lib/api";
import { API_URLS } from "@/shared/lib/api-urls";
import type { Credentials, Registration, User } from "./types";

export async function fetchMe(): Promise<User | null> {
  try {
    return await apiFetch<User>(API_URLS.auth.me);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function login(credentials: Credentials): Promise<User> {
  return apiFetch<User>(API_URLS.auth.login, {
    method: "POST",
    body: JSON.stringify(credentials),
  });
}

export function register(registration: Registration): Promise<User> {
  return apiFetch<User>(API_URLS.auth.register, {
    method: "POST",
    body: JSON.stringify(registration),
  });
}

export async function logout(): Promise<void> {
  beginLogout();
  await apiFetch(API_URLS.auth.logout, { method: "POST" });
}
