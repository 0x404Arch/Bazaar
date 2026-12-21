"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ApiError, apiFetch, beginLogout } from "@/lib/api";
import { useHydrated } from "@/lib/use-hydrated";

export type User = {
  id: number;
  username: string;
  email: string;
  is_seller: boolean;
  is_staff: boolean;
};

export type Credentials = {
  username: string;
  password: string;
};

export type Registration = Credentials & {
  email: string;
};

export const meKey = ["me"] as const;

async function fetchMe(): Promise<User | null> {
  try {
    return await apiFetch<User>("/api/auth/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

/** Current user, or null when anonymous. */
export function useMe() {
  const hydrated = useHydrated();
  return useQuery({
    queryKey: hydrated ? meKey : ([...meKey, "hydrating"] as const),
    queryFn: fetchMe,
    retry: false,
    enabled: hydrated,
  });
}

/**
 * Writes the session state. Cancels any in-flight /me fetch first so a stale
 * anonymous answer cannot overwrite a fresh login (or logout).
 */
async function seedMe(queryClient: QueryClient, user: User | null) {
  await queryClient.cancelQueries({ queryKey: meKey });
  queryClient.setQueryData(meKey, user);
}

export function useLogin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (credentials: Credentials) =>
      apiFetch<User>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(credentials),
      }),
    onSuccess: (user) => seedMe(queryClient, user),
  });
}

export function useRegister() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (registration: Registration) =>
      apiFetch<User>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(registration),
      }),
    onSuccess: (user) => seedMe(queryClient, user),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      beginLogout();
      await apiFetch("/api/auth/logout", { method: "POST" });
    },
    onSuccess: () => seedMe(queryClient, null),
  });
}
