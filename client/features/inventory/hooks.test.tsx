import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { myProductsPageKey } from "@/features/products/hooks";
import type { Product } from "@/features/products/types";
import type { Paginated } from "@/shared/lib/api";
import { useUpdateStock } from "./hooks";
import {
  createTestQueryClient,
  jsonResponse,
  mockFetch,
} from "@/test/utils";

const product: Product = {
  id: 7,
  name: "Ceramic Mug",
  description: "Hand painted mug",
  price: "299.00",
  stock: 12,
  is_low_stock: false,
  category: 3,
  category_name: "Home & Living",
  category_slug: "home-living",
  seller: 2,
  seller_username: "HomeEssentials",
  image_url: "/media/products/mug.jpg",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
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

describe("inventory stock hooks", () => {
  it("useUpdateStock invalidates cached inventory queries", async () => {
    mockFetch((url) =>
      url === "/api/products/7/stock/"
        ? jsonResponse({ ...product, stock: 2, is_low_stock: true })
        : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();
    const inventoryKey = myProductsPageKey(1, {
      ordering: "stock",
      lowStock: true,
    });
    queryClient.setQueryData(inventoryKey, page([product]));

    const { result } = renderHook(() => useUpdateStock(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: 7, stock: 2 });
    });

    await waitFor(() =>
      expect(queryClient.getQueryState(inventoryKey)?.isInvalidated).toBe(true),
    );
  });
});
