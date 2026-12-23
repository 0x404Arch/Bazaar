import { afterEach, describe, expect, it, vi } from "vitest";
import type { Paginated } from "@/shared/lib/api";
import {
  fetchDeliverySettings,
  fetchOrder,
  fetchOrders,
  fetchSellerOrders,
  placeOrder,
  updateSellerOrderStatus,
} from "./services";
import type { DeliverySettings, Order, SellerOrder } from "./types";
import { jsonResponse, mockFetch } from "@/test/utils";

const order: Order = {
  id: 12,
  status: "pending",
  status_display: "Pending",
  subtotal: "180.00",
  delivery_fee: "40.00",
  total: "220.00",
  shipping_name: "Asha Rao",
  shipping_phone: "9876543210",
  shipping_address: "12 MG Road, Bengaluru 560001",
  created_at: "2026-12-21T10:00:00Z",
  items: [],
};

const sellerOrder: SellerOrder = {
  id: 12,
  status: "pending",
  status_display: "Pending",
  created_at: "2026-12-21T10:00:00Z",
  shipping_name: "Asha Rao",
  shipping_phone: "9876543210",
  shipping_address: "12 MG Road, Bengaluru 560001",
  item_total: "120.00",
  items: [
    {
      id: 1,
      product: 3,
      product_name: "Fresh Apples (1kg)",
      image_url: "/media/products/apples.png",
      quantity: 2,
      price: "60.00",
      line_total: "120.00",
      status: "pending",
      status_display: "Pending",
    },
  ],
};

function page<T>(results: T[]): Paginated<T> {
  return { count: results.length, next: null, previous: null, results };
}

const settings: DeliverySettings = {
  delivery_fee: "40.00",
  free_delivery_above: "500.00",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("orders API functions", () => {
  it("only adds a page param past page 1", async () => {
    const fetchMock = mockFetch((url) =>
      url.startsWith("/api/orders")
        ? jsonResponse(page([order]))
        : undefined,
    );

    await fetchOrders();
    await fetchOrders(1);
    await fetchOrders(2);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/orders",
      "/api/orders",
      "/api/orders?page=2",
    ]);
  });

  it("fetches a single order by id", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/orders/12" ? jsonResponse(order) : undefined,
    );

    await expect(fetchOrder(12)).resolves.toEqual(order);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/orders/12");
  });

  it("posts the order as JSON", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/orders" ? jsonResponse(order, 201) : undefined,
    );
    const input = {
      items: [{ product_id: 3, quantity: 2 }],
      shipping_name: "Asha Rao",
      shipping_phone: "9876543210",
      shipping_address: "12 MG Road, Bengaluru 560001",
    };

    await expect(placeOrder(input)).resolves.toEqual(order);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/orders");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(init?.body as string)).toEqual(input);
  });


  it("fetches the public delivery settings", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/delivery-settings" ? jsonResponse(settings) : undefined,
    );

    await expect(fetchDeliverySettings()).resolves.toEqual(settings);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/delivery-settings");
  });

  it("fetches seller orders with status and page params", async () => {
    const fetchMock = mockFetch((url) =>
      url.startsWith("/api/seller/orders")
        ? jsonResponse(page([sellerOrder]))
        : undefined,
    );

    await expect(fetchSellerOrders()).resolves.toEqual(page([sellerOrder]));
    await fetchSellerOrders({ status: "pending", page: 2 });
    await fetchSellerOrders({ status: "not-a-status", page: 1 });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/seller/orders",
      "/api/seller/orders?status=pending&page=2",
      "/api/seller/orders",
    ]);
  });

  it("posts a seller order status update as JSON", async () => {
    const confirmed = {
      ...sellerOrder,
      status: "confirmed",
      status_display: "Confirmed",
    };
    const fetchMock = mockFetch((url, init) =>
      url === "/api/seller/orders/12/status/" && init?.method === "POST"
        ? jsonResponse(confirmed)
        : undefined,
    );

    await expect(updateSellerOrderStatus(12, "confirmed")).resolves.toEqual(
      confirmed,
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/seller/orders/12/status/");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(init?.body as string)).toEqual({ status: "confirmed" });
  });
});
