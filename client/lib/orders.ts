"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiFetch } from "@/lib/api";
import type { Paginated } from "@/lib/catalog";
import { useHydrated } from "@/lib/use-hydrated";

export type OrderItem = {
  id: number;
  /** Null when the seller deleted the product after the order was placed. */
  product: number | null;
  product_name: string;
  image_url: string | null;
  quantity: number;
  price: string;
  line_total: string;
};

export type Order = {
  id: number;
  status: string;
  status_display: string;
  subtotal: string;
  delivery_fee: string;
  total: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  created_at: string;
  items: OrderItem[];
};

/** Body for `POST /api/orders`. */
export type OrderInput = {
  items: { product_id: number; quantity: number }[];
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
};

/** Mirrors the server's flat fee and free-delivery threshold for estimates. */
export const DELIVERY_FEE = 40;
export const FREE_DELIVERY_THRESHOLD = 500;

export function deliveryFeeFor(subtotal: number): number {
  return subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
}

export function orderStatusVariant(status: string): "secondary" | "destructive" {
  return status === "cancelled" ? "destructive" : "secondary";
}

export function formatOrderDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export const ordersKey = ["orders"] as const;
export const ordersPageKey = (page: number) =>
  [...ordersKey, "list", page] as const;
export const orderKey = (id: string | number) =>
  [...ordersKey, "detail", String(id)] as const;

export function fetchOrders(page = 1): Promise<Paginated<Order>> {
  const query = page > 1 ? `?page=${page}` : "";
  return apiFetch<Paginated<Order>>(`/api/orders${query}`);
}

export function fetchOrder(id: string | number): Promise<Order> {
  return apiFetch<Order>(`/api/orders/${id}`);
}

export function placeOrder(input: OrderInput): Promise<Order> {
  return apiFetch<Order>("/api/orders", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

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

export function usePlaceOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: placeOrder,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ordersKey }),
  });
}
