import { apiFetch, type Paginated } from "@/shared/lib/api";
import { API_URLS } from "@/shared/lib/api-urls";
import type {
  Category,
  MyProductsQuery,
  Product,
  ProductFilters,
  ProductInput,
} from "./types";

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
    const data = await apiFetch<Paginated<Category>>(
      `${API_URLS.categories}${query}`,
    );
    categories.push(...data.results);
    if (!data.next) {
      return categories;
    }
  }
}

export function fetchProducts(
  filters: ProductFilters = {},
): Promise<Paginated<Product>> {
  return apiFetch<Paginated<Product>>(
    `${API_URLS.products.collection}${productQuery(filters)}`,
  );
}

export function fetchProduct(id: string | number): Promise<Product> {
  return apiFetch<Product>(API_URLS.products.detail(id));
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
    `${API_URLS.products.mine}${myProductsQueryString(query)}`,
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
  return apiFetch<Product>(API_URLS.products.collection, {
    method: "POST",
    body: toFormData(input),
  });
}

export function updateProduct(
  id: number,
  input: ProductInput,
): Promise<Product> {
  if (input.image instanceof File) {
    return apiFetch<Product>(API_URLS.products.detail(id), {
      method: "PATCH",
      body: toFormData(input),
    });
  }
  const { image, ...fields } = input;
  // JSON lets the API clear an image with null; omit the key to keep it.
  const body = JSON.stringify(
    image === null ? { ...fields, image: null } : fields,
  );
  return apiFetch<Product>(API_URLS.products.detail(id), {
    method: "PATCH",
    body,
  });
}

export function deleteProduct(id: number): Promise<null> {
  return apiFetch<null>(API_URLS.products.detail(id), { method: "DELETE" });
}
