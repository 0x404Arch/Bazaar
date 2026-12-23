import { afterEach, describe, expect, it, vi } from "vitest";
import type { Paginated } from "@/shared/lib/api";
import {
  fetchCategories,
  fetchMyProducts,
  fetchProduct,
  fetchProducts,
} from "./services";
import type { Category, Product } from "./types";
import { jsonResponse, mockFetch } from "@/test/utils";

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("catalog API functions", () => {
  it("builds product list query params from filters", async () => {
    const fetchMock = mockFetch((url) =>
      url.startsWith("/api/products")
        ? jsonResponse(page([product]))
        : undefined,
    );

    await fetchProducts({ category: "fashion", search: "shirt", page: 2 });
    await fetchProducts({ category: "", search: "", page: 1 });
    await fetchProducts();

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/products?category=fashion&search=shirt&page=2",
      "/api/products",
      "/api/products",
    ]);
  });

  it("sends price, stock, seller and ordering filters", async () => {
    const fetchMock = mockFetch((url) =>
      url.startsWith("/api/products")
        ? jsonResponse(page([product]))
        : undefined,
    );

    await fetchProducts({
      category: "fashion,home-living",
      minPrice: 0,
      maxPrice: 100,
      inStock: true,
      seller: "FreshMart",
      ordering: "price",
      page: 2,
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/products?category=fashion%2Chome-living&min_price=0&max_price=100&in_stock=true&seller=FreshMart&ordering=price&page=2",
    );
  });

  it("fetches a single product by id", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );

    await expect(fetchProduct(7)).resolves.toEqual(product);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/products/7");
  });

  it("fetchCategories follows pagination until next is null", async () => {
    const extra: Category = {
      id: 3,
      name: "Sports",
      slug: "sports",
      product_count: 0,
    };
    const fetchMock = mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories, { next: "next-url" }));
      }
      if (url === "/api/categories?page=2") {
        return jsonResponse(page([extra]));
      }
      return undefined;
    });

    await expect(fetchCategories()).resolves.toEqual([...categories, extra]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/categories",
      "/api/categories?page=2",
    ]);
  });

  it("fetchMyProducts builds query params for page, ordering and low stock", async () => {
    const fetchMock = mockFetch((url) =>
      url.startsWith("/api/products/mine")
        ? jsonResponse(page([{ ...product, stock: 2, is_low_stock: true }]))
        : undefined,
    );

    const lowStock = await fetchMyProducts({ ordering: "stock", lowStock: true });
    await fetchMyProducts();
    await fetchMyProducts({ page: 1 });
    await fetchMyProducts({ page: 2 });

    expect(lowStock.results[0].is_low_stock).toBe(true);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/products/mine?low_stock=true&ordering=stock",
      "/api/products/mine",
      "/api/products/mine",
      "/api/products/mine?page=2",
    ]);
  });
});
