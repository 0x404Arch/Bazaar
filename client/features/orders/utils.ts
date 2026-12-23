import type { DeliverySettings } from "./types";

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
