import {
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type Paginated } from "@/shared/lib/api";
import {
  categoriesKey,
  myProductsPageKey,
  productKey,
  productListKey,
  useCategories,
  useCreateProduct,
  useMyProducts,
  useProduct,
  useProducts,
} from "./hooks";
import { deleteProduct, updateProduct } from "./services";
import type { Category, Product } from "./types";
import {
  createTestQueryClient,
  jsonResponse,
  mockFetch,
  noContentResponse,
} from "@/test/utils";

const categories: Category[] = [
  { id: 1, name: "Fresh Produce", slug: "fresh-produce", product_count: 2 },
  { id: 2, name: "Fashion", slug: "fashion", product_count: 1 },
];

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

function page<T>(results: T[], extra: Partial<Paginated<T>> = {}): Paginated<T> {
  return { count: results.length, next: null, previous: null, results, ...extra };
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

/** Uses the app's default retry count so per-query retry overrides are exercised. */
function retryingWrapperFor() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: 3, retryDelay: 0, gcTime: Infinity },
    },
  });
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

describe("catalog hooks", () => {
  it("useCategories unwraps the paginated results", async () => {
    mockFetch((url) =>
      url === "/api/categories" ? jsonResponse(page(categories)) : undefined,
    );
    const { wrapper } = wrapperFor();

    const { result } = renderHook(() => useCategories(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(categories);
  });

  it("renders the loading state during server rendering even if categories are cached", () => {
    mockFetch(() => undefined);
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(categoriesKey, categories);

    function Probe() {
      const result = useCategories();
      return <p>{result.isPending ? "loading" : result.data?.[0]?.name}</p>;
    }

    const html = renderToString(
      <QueryClientProvider client={queryClient}>
        <Probe />
      </QueryClientProvider>,
    );

    expect(html).toContain("loading");
  });

  it("useProducts normalizes filters into the query key", async () => {
    const fetchMock = mockFetch((url) =>
      url.startsWith("/api/products")
        ? jsonResponse(page([product], { count: 21, next: "next-url" }))
        : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();

    const { result } = renderHook(
      () => useProducts({ category: "fashion", search: "shirt" }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/products?category=fashion&search=shirt",
    );
    expect(result.current.data?.next).toBe("next-url");
    expect(
      queryClient.getQueryData(
        productListKey({ category: "fashion", search: "shirt", page: 1 }),
      ),
    ).toEqual(page([product], { count: 21, next: "next-url" }));
  });

  it("useProducts keys the cache by the extended filters", async () => {
    const fetchMock = mockFetch((url) =>
      url.startsWith("/api/products")
        ? jsonResponse(page([product]))
        : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();

    const { result } = renderHook(
      () =>
        useProducts({
          category: "fashion",
          minPrice: "0",
          maxPrice: "100",
          inStock: true,
          seller: "FreshMart",
          ordering: "price",
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/products?category=fashion&min_price=0&max_price=100&in_stock=true&seller=FreshMart&ordering=price",
    );
    expect(
      queryClient.getQueryData(
        productListKey({
          category: "fashion",
          search: "",
          page: 1,
          minPrice: "0",
          maxPrice: "100",
          inStock: true,
          seller: "FreshMart",
          ordering: "price",
        }),
      ),
    ).toEqual(page([product]));
  });

  it("useProduct uses a detail query key containing the id", async () => {
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();

    const { result } = renderHook(() => useProduct(7), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(queryClient.getQueryData(productKey(7))).toEqual(product);
  });

  it("useMyProducts keys the cache by page", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/products/mine?page=2"
        ? jsonResponse(page([product]))
        : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();

    const { result } = renderHook(
      () => useMyProducts({ page: 2 }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/products/mine?page=2");
    expect(queryClient.getQueryData(myProductsPageKey(2))).toEqual(
      page([product]),
    );
  });

  it("useMyProducts passes low-stock and ordering options to the API and cache key", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/products/mine?low_stock=true&ordering=stock"
        ? jsonResponse(page([product]))
        : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();

    const { result } = renderHook(
      () => useMyProducts({ ordering: "stock", lowStock: true }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/products/mine?low_stock=true&ordering=stock",
    );
    expect(
      queryClient.getQueryData(
        myProductsPageKey(1, { ordering: "stock", lowStock: true }),
      ),
    ).toEqual(page([product]));
  });

  it("does not retry a 404 on useProducts or useMyProducts", async () => {
    const fetchMock = mockFetch((url) =>
      url.startsWith("/api/products")
        ? jsonResponse({ detail: "Invalid page." }, 404)
        : undefined,
    );
    const { wrapper } = retryingWrapperFor();

    const products = renderHook(() => useProducts({ page: 9 }), { wrapper });
    await waitFor(() => expect(products.result.current.isError).toBe(true));
    expect(products.result.current.error).toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const mine = renderHook(() => useMyProducts({ page: 2 }), { wrapper });
    await waitFor(() => expect(mine.result.current.isError).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("still retries non-404 failures on catalog queries", async () => {
    const fetchMock = mockFetch((url) =>
      url.startsWith("/api/products")
        ? jsonResponse({ detail: "boom" }, 500)
        : undefined,
    );
    const { wrapper } = retryingWrapperFor();

    const { result } = renderHook(() => useProducts(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    // One initial attempt plus the default three retries.
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("product mutations invalidate every cached my-products page", async () => {
    mockFetch((url) => {
      if (url === "/api/products") {
        return jsonResponse(product, 201);
      }
      return undefined;
    });
    const { queryClient, wrapper } = wrapperFor();
    queryClient.setQueryData(myProductsPageKey(2), page([product]));

    const { result } = renderHook(() => useCreateProduct(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        name: "Ceramic Mug",
        description: "Hand painted mug",
        price: "299",
        stock: "12",
        category: "3",
      });
    });

    await waitFor(() =>
      expect(
        queryClient.getQueryState(myProductsPageKey(2))?.isInvalidated,
      ).toBe(true),
    );
  });

  it("createProduct sends multipart FormData and invalidates products", async () => {
    const listKey = productListKey({ category: "", search: "", page: 1 });
    const fetchMock = mockFetch((url) => {
      if (url === "/api/products") {
        return jsonResponse(product, 201);
      }
      return undefined;
    });
    const { queryClient, wrapper } = wrapperFor();
    queryClient.setQueryData(listKey, page([product]));

    const { result } = renderHook(() => useCreateProduct(), { wrapper });
    const image = new File(["bytes"], "mug.jpg", { type: "image/jpeg" });

    await act(async () => {
      await result.current.mutateAsync({
        name: "Ceramic Mug",
        description: "Hand painted mug",
        price: "299",
        stock: "12",
        category: "3",
        image,
      });
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/products");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBeInstanceOf(FormData);
    const body = init?.body as FormData;
    expect(body.get("name")).toBe("Ceramic Mug");
    expect(body.get("description")).toBe("Hand painted mug");
    expect(body.get("price")).toBe("299");
    expect(body.get("stock")).toBe("12");
    expect(body.get("category")).toBe("3");
    expect(body.get("image")).toBe(image);
    expect((init?.headers as Headers).get("Content-Type")).toBeNull();

    await waitFor(() =>
      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true),
    );
  });

  it("updateProduct PATCHes JSON without a file and nulls a removed image", async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/products/7" && init?.method === "PATCH") {
        return jsonResponse({ ...product, name: "Updated Mug" });
      }
      if (url === "/api/products/7" && init?.method === "DELETE") {
        return noContentResponse();
      }
      return undefined;
    });

    const base = {
      name: "Updated Mug",
      description: "Hand painted mug",
      price: "299",
      category: "3",
    };
    const updated = await updateProduct(7, base);
    await updateProduct(7, { ...base, image: null });
    await deleteProduct(7);

    expect(updated.name).toBe("Updated Mug");

    const [firstUrl, firstInit] = fetchMock.mock.calls[0];
    expect(firstUrl).toBe("/api/products/7");
    expect(firstInit?.method).toBe("PATCH");
    const firstBody = JSON.parse(firstInit?.body as string) as Record<
      string,
      unknown
    >;
    expect(firstBody).toEqual(base);
    expect(firstBody).not.toHaveProperty("image");
    expect(firstBody).not.toHaveProperty("stock");
    expect((firstInit?.headers as Headers).get("Content-Type")).toBe(
      "application/json",
    );

    const secondInit = fetchMock.mock.calls[1][1];
    expect(JSON.parse(secondInit?.body as string)).toEqual({
      ...base,
      image: null,
    });

    expect(fetchMock.mock.calls[2][1]?.method).toBe("DELETE");
  });

  it("updateProduct PATCHes FormData when a new image is chosen", async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/products/7" && init?.method === "PATCH") {
        return jsonResponse(product);
      }
      return undefined;
    });
    const image = new File(["bytes"], "mug.jpg", { type: "image/jpeg" });

    await updateProduct(7, {
      name: "Ceramic Mug",
      description: "Hand painted mug",
      price: "299",
      category: "3",
      image,
    });

    const [, init] = fetchMock.mock.calls[0];
    expect(init?.method).toBe("PATCH");
    expect(init?.body).toBeInstanceOf(FormData);
    const body = init?.body as FormData;
    expect(body.get("name")).toBe("Ceramic Mug");
    expect(body.get("image")).toBe(image);
    expect(body.get("stock")).toBeNull();
    expect((init?.headers as Headers).get("Content-Type")).toBeNull();
  });
});
