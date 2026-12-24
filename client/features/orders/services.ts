import { apiFetch, type Paginated } from "@/shared/lib/api";
import { API_URLS } from "@/shared/lib/api-urls";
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
  return apiFetch<Paginated<Order>>(`${API_URLS.orders.collection}${query}`);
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
    `${API_URLS.sellerOrders.collection}${query ? `?${query}` : ""}`,
  );
}

export function updateSellerOrderStatus(
  orderId: number,
  status: string,
): Promise<SellerOrder> {
  return apiFetch<SellerOrder>(API_URLS.sellerOrders.status(orderId), {
    method: "POST",
    body: JSON.stringify({ status }),
  });
}

export function fetchDeliverySettings(): Promise<DeliverySettings> {
  return apiFetch<DeliverySettings>(API_URLS.deliverySettings);
}

export function fetchOrder(id: string | number): Promise<Order> {
  return apiFetch<Order>(API_URLS.orders.detail(id));
}

export function placeOrder(input: OrderInput): Promise<Order> {
  return apiFetch<Order>(API_URLS.orders.collection, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
