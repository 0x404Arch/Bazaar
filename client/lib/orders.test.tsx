import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type { Paginated } from "@/lib/catalog";
import {
  deliveryFeeFor,
  fetchOrder,
  fetchOrders,
  orderKey,
  ordersPageKey,
  placeOrder,
  useOrder,
  useOrders,
  usePlaceOrder,
  type Order,
} from "@/lib/orders";
import {
  createTestQueryClient,
  jsonResponse,
  mockFetch,
} from "@/test-utils";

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

function page<T>(results: T[]): Paginated<T> {
  return { count: results.length, next: null, previous: null, results };
}

function wrapperFor() {
  const queryClient = createTestQueryClient();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return { queryClient, wrapper: Wrapper };
}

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

  it("estimates the flat fee and waives it from ₹500", () => {
    expect(deliveryFeeFor(0)).toBe(40);
    expect(deliveryFeeFor(499.99)).toBe(40);
    expect(deliveryFeeFor(500)).toBe(0);
  });
});

describe("orders hooks", () => {
  it("useOrders keys the cache by page and skips retries for 404", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: 3, retryDelay: 0, gcTime: Infinity } },
    });
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    }
    const fetchMock = mockFetch((url) =>
      url === "/api/orders?page=9"
        ? jsonResponse({ detail: "Invalid page." }, 404)
        : undefined,
    );

    const { result } = renderHook(() => useOrders(9), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(ordersPageKey(9))).toBeUndefined();
  });

  it("useOrder skips retries for a 404 and caches under the order key", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: 3, retryDelay: 0, gcTime: Infinity } },
    });
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    }
    const fetchMock = mockFetch((url) =>
      url === "/api/orders/12"
        ? jsonResponse({ detail: "Not found." }, 404)
        : undefined,
    );

    const { result } = renderHook(() => useOrder(12), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect((result.current.error as ApiError).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(orderKey(12))).toBeUndefined();
  });

  it("usePlaceOrder invalidates cached order pages", async () => {
    mockFetch((url) =>
      url === "/api/orders" ? jsonResponse(order, 201) : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();
    queryClient.setQueryData(ordersPageKey(1), page([order]));

    const { result } = renderHook(() => usePlaceOrder(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        items: [{ product_id: 3, quantity: 2 }],
        shipping_name: "Asha Rao",
        shipping_phone: "9876543210",
        shipping_address: "12 MG Road, Bengaluru 560001",
      });
    });

    await waitFor(() =>
      expect(
        queryClient.getQueryState(ordersPageKey(1))?.isInvalidated,
      ).toBe(true),
    );
  });
});
