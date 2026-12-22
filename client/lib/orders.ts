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
  status: string;
  status_display: string;
};

export type SellerOrder = {
  id: number;
  status: string;
  status_display: string;
  created_at: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  item_total: string;
  items: OrderItem[];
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

/** Current server delivery settings. Decimals arrive as strings such as "40.00". */
export type DeliverySettings = {
  delivery_fee: string;
  /** Null when the admin configured no free-delivery threshold. */
  free_delivery_above: string | null;
};

/** Rounds money to paise so binary floats like 19.99 × 5 compare like server decimals. */
function toPaise(amount: number): number {
  return Math.round(amount * 100);
}

export function meetsFreeDelivery(subtotal: number, threshold: string): boolean {
  return toPaise(subtotal) >= toPaise(Number(threshold));
}

export function deliveryFeeFor(
  subtotal: number,
  settings: DeliverySettings,
): number {
  const threshold = settings.free_delivery_above;
  if (threshold !== null && meetsFreeDelivery(subtotal, threshold)) {
    return 0;
  }
  return Number(settings.delivery_fee);
}

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const ORDER_STATUS_OPTIONS = ORDER_STATUSES.map((status) => ({
  value: status,
  label: ORDER_STATUS_LABELS[status],
}));

export const SELLER_STATUS_TRANSITIONS: Record<
  OrderStatus,
  readonly OrderStatus[]
> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export function normalizeOrderStatus(status: string | null | undefined): string {
  return status && (ORDER_STATUSES as readonly string[]).includes(status)
    ? status
    : "";
}

export function sellerStatusTransitions(status: string): OrderStatus[] {
  if (normalizeOrderStatus(status) === "") {
    return [];
  }
  return [...SELLER_STATUS_TRANSITIONS[status as OrderStatus]];
}

export function sellerStatusActionLabel(
  current: string,
  next: OrderStatus,
): string {
  if (next === "cancelled") {
    return "Cancel";
  }
  if (current === "pending" && next === "confirmed") {
    return "Confirm";
  }
  if (current === "confirmed" && next === "shipped") {
    return "Mark shipped";
  }
  if (current === "shipped" && next === "delivered") {
    return "Mark delivered";
  }
  return `Mark ${ORDER_STATUS_LABELS[next]}`;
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

export function fetchOrders(page = 1): Promise<Paginated<Order>> {
  const query = page > 1 ? `?page=${page}` : "";
  return apiFetch<Paginated<Order>>(`/api/orders${query}`);
}

export type SellerOrdersQuery = {
  page?: number;
  status?: string;
};

export function fetchSellerOrders({
  page = 1,
  status = "",
}: SellerOrdersQuery = {}): Promise<Paginated<SellerOrder>> {
  const params = new URLSearchParams();
  const normalizedStatus = normalizeOrderStatus(status);
  if (normalizedStatus) {
    params.set("status", normalizedStatus);
  }
  if (page > 1) {
    params.set("page", String(page));
  }
  const query = params.toString();
  return apiFetch<Paginated<SellerOrder>>(
    `/api/seller/orders${query ? `?${query}` : ""}`,
  );
}

export function updateSellerOrderStatus(
  orderId: number,
  status: string,
): Promise<SellerOrder> {
  return apiFetch<SellerOrder>(`/api/seller/orders/${orderId}/status/`, {
    method: "POST",
    body: JSON.stringify({ status }),
  });
}

export function fetchDeliverySettings(): Promise<DeliverySettings> {
  return apiFetch<DeliverySettings>("/api/delivery-settings");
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
