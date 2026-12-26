"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useHydrated } from "@/shared/hooks/use-hydrated";
import { fetchMe, login, logout, register } from "./services";
import type { Credentials, Registration, User } from "./types";

export const meKey = ["me"] as const;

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
 * Whether to offer the "Become a Seller" entry. Hidden until the session is
 * known, and for anyone who is already a seller.
 */
export function useShowBecomeSeller(): boolean {
  const me = useMe();
  return me.isSuccess && !me.data?.is_seller;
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
    mutationFn: (credentials: Credentials) => login(credentials),
    onSuccess: (user) => seedMe(queryClient, user),
  });
}

export function useRegister() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (registration: Registration) => register(registration),
    onSuccess: (user) => seedMe(queryClient, user),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: logout,
    onSuccess: () => seedMe(queryClient, null),
  });
}
