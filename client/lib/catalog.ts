"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiFetch } from "@/lib/api";
import { useHydrated } from "@/lib/use-hydrated";

export type Category = {
  id: number;
  name: string;
  slug: string;
  product_count: number;
};

export type Product = {
  id: number;
  name: string;
  description: string;
  price: string;
  stock: number;
  is_low_stock: boolean;
  category: number;
  category_name: string;
  category_slug: string;
  seller: number;
  seller_username: string;
  image_url: string | null;
  created_at: string;
  updated_at: string;
};

export type Paginated<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};

export type ProductFilters = {
  /** Comma-separated category slugs. */
  category?: string;
  search?: string;
  minPrice?: string | number;
  maxPrice?: string | number;
  inStock?: boolean;
  seller?: string;
  ordering?: string;
  page?: number;
};

/** Form values for creating or editing a product. Stock is only sent on create. */
export type ProductInput = {
  name: string;
  description: string;
  price: string;
  stock?: string;
  category: string;
  image?: File | null;
};

export type MyProductsQuery = {
  page?: number;
  ordering?: string;
  lowStock?: boolean;
};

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

/** Prices arrive as decimal strings such as "120.00". */
export function formatPrice(price: string): string {
  const amount = Number(price);
  if (!Number.isFinite(amount)) {
    return `₹${price}`;
  }
  return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function hasValue(value: string | number | undefined): value is string | number {
  return value !== undefined && value !== "";
}

function productQuery(filters: ProductFilters): string {
  const params = new URLSearchParams();
  if (filters.category) {
    params.set("category", filters.category);
  }
  if (filters.search) {
    params.set("search", filters.search);
  }
  if (hasValue(filters.minPrice)) {
    params.set("min_price", String(filters.minPrice));
  }
  if (hasValue(filters.maxPrice)) {
    params.set("max_price", String(filters.maxPrice));
  }
  if (filters.inStock) {
    params.set("in_stock", "true");
  }
  if (filters.seller) {
    params.set("seller", filters.seller);
  }
  if (filters.ordering) {
    params.set("ordering", filters.ordering);
  }
  if (filters.page && filters.page > 1) {
    params.set("page", String(filters.page));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export async function fetchCategories(): Promise<Category[]> {
  const categories: Category[] = [];
  for (let page = 1; ; page += 1) {
    const query = page > 1 ? `?page=${page}` : "";
    const data = await apiFetch<Paginated<Category>>(`/api/categories${query}`);
    categories.push(...data.results);
    if (!data.next) {
      return categories;
    }
  }
}

export function fetchProducts(
  filters: ProductFilters = {},
): Promise<Paginated<Product>> {
  return apiFetch<Paginated<Product>>(`/api/products${productQuery(filters)}`);
}

export function fetchProduct(id: string | number): Promise<Product> {
  return apiFetch<Product>(`/api/products/${id}`);
}

function myProductsQueryString(query: MyProductsQuery): string {
  const params = new URLSearchParams();
  if (query.lowStock) {
    params.set("low_stock", "true");
  }
  if (query.ordering) {
    params.set("ordering", query.ordering);
  }
  if (query.page && query.page > 1) {
    params.set("page", String(query.page));
  }
  const search = params.toString();
  return search ? `?${search}` : "";
}

export function fetchMyProducts(
  query: MyProductsQuery = {},
): Promise<Paginated<Product>> {
  return apiFetch<Paginated<Product>>(
    `/api/products/mine${myProductsQueryString(query)}`,
  );
}

function toFormData(input: ProductInput): FormData {
  const form = new FormData();
  form.append("name", input.name);
  form.append("description", input.description);
  form.append("price", input.price);
  if (input.stock !== undefined) {
    form.append("stock", input.stock);
  }
  form.append("category", input.category);
  if (input.image) {
    form.append("image", input.image);
  }
  return form;
}

export function createProduct(input: ProductInput): Promise<Product> {
  return apiFetch<Product>("/api/products", {
    method: "POST",
    body: toFormData(input),
  });
}

export function updateProduct(
  id: number,
  input: ProductInput,
): Promise<Product> {
  if (input.image instanceof File) {
    return apiFetch<Product>(`/api/products/${id}`, {
      method: "PATCH",
      body: toFormData(input),
    });
  }
  const { image, ...fields } = input;
  // JSON lets the API clear an image with null; omit the key to keep it.
  const body = JSON.stringify(
    image === null ? { ...fields, image: null } : fields,
  );
  return apiFetch<Product>(`/api/products/${id}`, {
    method: "PATCH",
    body,
  });
}

export function deleteProduct(id: number): Promise<null> {
  return apiFetch<null>(`/api/products/${id}`, { method: "DELETE" });
}

export function updateProductStock(id: number, stock: number): Promise<Product> {
  return apiFetch<Product>(`/api/products/${id}/stock/`, {
    method: "POST",
    body: JSON.stringify({ stock }),
  });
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

export function useUpdateStock() {
  const invalidate = useInvalidateProducts();
  return useMutation({
    mutationFn: ({ id, stock }: { id: number; stock: number }) =>
      updateProductStock(id, stock),
    onSuccess: () => invalidate(),
  });
}
