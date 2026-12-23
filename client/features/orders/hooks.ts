"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/shared/lib/api";
import { useHydrated } from "@/shared/hooks/use-hydrated";
import {
  fetchDeliverySettings,
  fetchOrder,
  fetchOrders,
  fetchSellerOrders,
  placeOrder,
  updateSellerOrderStatus,
} from "./services";
import type { SellerOrdersQuery } from "./types";
import { normalizeOrderStatus } from "./utils";

export const ordersKey = ["orders"] as const;
export const sellerOrdersKey = ["seller-orders"] as const;
export const deliverySettingsKey = ["delivery-settings"] as const;
export const ordersPageKey = (page: number) =>
  [...ordersKey, "list", page] as const;
export const orderKey = (id: string | number) =>
  [...ordersKey, "detail", String(id)] as const;
export const sellerOrdersPageKey = (status = "", page = 1) =>
  [
    ...sellerOrdersKey,
    "list",
    normalizeOrderStatus(status),
    page > 1 ? page : 1,
  ] as const;

/**
 * Skips retries for 404s (an out-of-range page will not change on retry) and
 * otherwise keeps the client's configured retry count (3 by default).
 */
function useOrdersRetry() {
  const queryClient = useQueryClient();
  const configured = queryClient.getDefaultOptions().queries?.retry;
  if (configured === false) {
    return false;
  }
  const retries = typeof configured === "number" ? configured : 3;
  return (failureCount: number, error: Error) =>
    !(error instanceof ApiError && error.status === 404) &&
    failureCount < retries;
}

export function useOrders(page = 1) {
  const normalized = page > 1 ? page : 1;
  const hydrated = useHydrated();
  const retry = useOrdersRetry();
  const key = ordersPageKey(normalized);
  return useQuery({
    queryKey: hydrated ? key : ([...key, "hydrating"] as const),
    queryFn: () => fetchOrders(normalized),
    retry,
    enabled: hydrated,
  });
}

export function useOrder(id: string | number) {
  const hydrated = useHydrated();
  const retry = useOrdersRetry();
  const key = orderKey(id);
  return useQuery({
    queryKey: hydrated ? key : ([...key, "hydrating"] as const),
    queryFn: () => fetchOrder(id),
    retry,
    enabled: hydrated && Boolean(id),
  });
}

export function useSellerOrders({
  page = 1,
  status = "",
}: SellerOrdersQuery = {}) {
  const normalizedPage = page > 1 ? page : 1;
  const normalizedStatus = normalizeOrderStatus(status);
  const hydrated = useHydrated();
  const retry = useOrdersRetry();
  const key = sellerOrdersPageKey(normalizedStatus, normalizedPage);
  return useQuery({
    queryKey: hydrated ? key : ([...key, "hydrating"] as const),
    queryFn: () =>
      fetchSellerOrders({ page: normalizedPage, status: normalizedStatus }),
    retry,
    enabled: hydrated,
  });
}

/** Delivery settings are public, so this can run before or without a session. */
export function useDeliverySettings(options: { enabled?: boolean } = {}) {
  const hydrated = useHydrated();
  const retry = useOrdersRetry();
  return useQuery({
    queryKey: hydrated
      ? deliverySettingsKey
      : ([...deliverySettingsKey, "hydrating"] as const),
    queryFn: fetchDeliverySettings,
    retry,
    enabled: hydrated && (options.enabled ?? true),
  });
}

export function usePlaceOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: placeOrder,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ordersKey }),
  });
}

export function useUpdateSellerOrderStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, status }: { orderId: number; status: string }) =>
      updateSellerOrderStatus(orderId, status),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: sellerOrdersKey }),
        queryClient.invalidateQueries({ queryKey: ordersKey }),
      ]),
  });
}
