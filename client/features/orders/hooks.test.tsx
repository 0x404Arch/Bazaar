import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type Paginated } from "@/shared/lib/api";
import {
  deliverySettingsKey,
  orderKey,
  ordersPageKey,
  sellerOrdersPageKey,
  useDeliverySettings,
  useOrder,
  useOrders,
  usePlaceOrder,
  useSellerOrders,
  useUpdateSellerOrderStatus,
} from "./hooks";
import type { DeliverySettings, Order, SellerOrder } from "./types";
import {
  createTestQueryClient,
  jsonResponse,
  mockFetch,
} from "@/test/utils";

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

  it("useDeliverySettings caches under the delivery settings key", async () => {
    const { queryClient, wrapper } = wrapperFor();
    const fetchMock = mockFetch((url) =>
      url === "/api/delivery-settings" ? jsonResponse(settings) : undefined,
    );

    const { result } = renderHook(() => useDeliverySettings(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(deliverySettingsKey)).toEqual(settings);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("useDeliverySettings skips retries when the settings are unconfigured", async () => {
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
      url === "/api/delivery-settings"
        ? jsonResponse({ detail: "Delivery settings are not configured." }, 404)
        : undefined,
    );

    const { result } = renderHook(() => useDeliverySettings(), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect((result.current.error as ApiError).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(deliverySettingsKey)).toBeUndefined();
  });

  it("useDeliverySettings does not fetch while disabled", async () => {
    const fetchMock = mockFetch(() => undefined);
    const { wrapper } = wrapperFor();

    const { result } = renderHook(
      () => useDeliverySettings({ enabled: false }),
      { wrapper },
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.isFetching).toBe(false);
  });

  it("useSellerOrders keys by status and page and skips retries for 404", async () => {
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
      url === "/api/seller/orders?status=pending&page=9"
        ? jsonResponse({ detail: "Invalid page." }, 404)
        : undefined,
    );

    const { result } = renderHook(
      () => useSellerOrders({ status: "pending", page: 9 }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      queryClient.getQueryData(sellerOrdersPageKey("pending", 9)),
    ).toBeUndefined();
  });

  it("useSellerOrders renders loading during server rendering even if cached", () => {
    mockFetch(() => undefined);
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(sellerOrdersPageKey("", 1), page([sellerOrder]));

    function Probe() {
      const result = useSellerOrders({ page: 1, status: "" });
      return <p>{result.isPending ? "loading" : "ready"}</p>;
    }

    const html = renderToString(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>,
    );

    expect(html).toContain("loading");
  });

  it("useUpdateSellerOrderStatus invalidates seller and buyer order caches", async () => {
    mockFetch((url) =>
      url === "/api/seller/orders/12/status/"
        ? jsonResponse({
            ...sellerOrder,
            status: "confirmed",
            status_display: "Confirmed",
          })
        : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();
    const sellerKey = sellerOrdersPageKey("", 1);
    queryClient.setQueryData(sellerKey, page([sellerOrder]));
    queryClient.setQueryData(ordersPageKey(1), page([order]));

    const { result } = renderHook(() => useUpdateSellerOrderStatus(), {
      wrapper,
    });
    await act(async () => {
      await result.current.mutateAsync({ orderId: 12, status: "confirmed" });
    });

    await waitFor(() =>
      expect(queryClient.getQueryState(sellerKey)?.isInvalidated).toBe(true),
    );
    expect(
      queryClient.getQueryState(ordersPageKey(1))?.isInvalidated,
    ).toBe(true);
  });
});
