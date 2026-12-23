"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/shared/lib/api";
import { useHydrated } from "@/shared/hooks/use-hydrated";
import {
  createProduct,
  deleteProduct,
  fetchCategories,
  fetchMyProducts,
  fetchProduct,
  fetchProducts,
  updateProduct,
} from "./services";
import type {
  MyProductsQuery,
  ProductFilters,
  ProductInput,
} from "./types";

export const categoriesKey = ["categories"] as const;
export const productsKey = ["products"] as const;
export const productListKey = (filters: ProductFilters) =>
  [...productsKey, "list", filters] as const;
export const productKey = (id: string | number) =>
  [...productsKey, "detail", String(id)] as const;
export const myProductsKey = [...productsKey, "mine"] as const;
export const myProductsPageKey = (
  page: number,
  options: { ordering?: string; lowStock?: boolean } = {},
): readonly (string | number | boolean)[] => {
  const normalized = page > 1 ? page : 1;
  if (!options.ordering && !options.lowStock) {
    return [...myProductsKey, normalized];
  }
  return [
    ...myProductsKey,
    normalized,
    options.ordering ?? "",
    Boolean(options.lowStock),
  ];
};

function hasValue(value: string | number | undefined): value is string | number {
  return value !== undefined && value !== "";
}

export function useCategories() {
  const hydrated = useHydrated();
  return useQuery({
    // Before hydration, use a separate key so cached data from another
    // component cannot change the first client render during hydration.
    queryKey: hydrated ? categoriesKey : ([...categoriesKey, "hydrating"] as const),
    queryFn: fetchCategories,
    enabled: hydrated,
  });
}

/**
 * Skips retries for 404s (an out-of-range page will not change on retry) and
 * otherwise keeps the client's configured retry count (3 by default).
 */
function useCatalogRetry() {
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

export function useProducts(filters: ProductFilters = {}) {
  const normalized: ProductFilters = {
    category: filters.category ?? "",
    search: filters.search ?? "",
    page: filters.page && filters.page > 1 ? filters.page : 1,
  };
  if (hasValue(filters.minPrice)) {
    normalized.minPrice = String(filters.minPrice);
  }
  if (hasValue(filters.maxPrice)) {
    normalized.maxPrice = String(filters.maxPrice);
  }
  if (filters.inStock) {
    normalized.inStock = true;
  }
  if (filters.seller?.trim()) {
    normalized.seller = filters.seller.trim();
  }
  if (filters.ordering) {
    normalized.ordering = filters.ordering;
  }
  const hydrated = useHydrated();
  const retry = useCatalogRetry();
  const key = productListKey(normalized);
  return useQuery({
    queryKey: hydrated ? key : ([...key, "hydrating"] as const),
    queryFn: () => fetchProducts(normalized),
    retry,
    enabled: hydrated,
  });
}

export function useProduct(id: string | number) {
  const hydrated = useHydrated();
  const key = productKey(id);
  return useQuery({
    queryKey: hydrated ? key : ([...key, "hydrating"] as const),
    queryFn: () => fetchProduct(id),
    enabled: hydrated && Boolean(id),
  });
}

export function useMyProducts(query: MyProductsQuery = {}) {
  const page = query.page && query.page > 1 ? query.page : 1;
  const ordering = query.ordering?.trim() || undefined;
  const lowStock = Boolean(query.lowStock);
  const hydrated = useHydrated();
  const retry = useCatalogRetry();
  const key = myProductsPageKey(page, { ordering, lowStock });
  return useQuery({
    queryKey: hydrated ? key : ([...key, "hydrating"] as const),
    queryFn: () => fetchMyProducts({ page, ordering, lowStock }),
    retry,
    enabled: hydrated,
  });
}

function useInvalidateProducts() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: productsKey });
}

export function useCreateProduct() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: createProduct,
    onSuccess: () => invalidate(),
  });
}

export function useUpdateProduct() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: ProductInput }) =>
      updateProduct(id, input),
    onSuccess: () => invalidate(),
  });
}

export function useDeleteProduct() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: deleteProduct,
    onSuccess: () => invalidate(),
  });
}
