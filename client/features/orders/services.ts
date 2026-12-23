import { apiFetch, type Paginated } from "@/shared/lib/api";
import type {
  DeliverySettings,
  Order,
  OrderInput,
  SellerOrder,
  SellerOrdersQuery,
} from "./types";
import { normalizeOrderStatus } from "./utils";

export function fetchOrders(page = 1): Promise<Paginated<Order>> {
  const query = page > 1 ? `?page=${page}` : "";
  return apiFetch<Paginated<Order>>(`/api/orders${query}`);
}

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
