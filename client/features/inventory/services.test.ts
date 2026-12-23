import { afterEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@/features/products/types";
import { updateProductStock } from "./services";
import { jsonResponse, mockFetch } from "@/test/utils";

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("inventory stock API", () => {
  it("updateProductStock posts the new stock and returns the product", async () => {
    const updated = { ...product, stock: 2, is_low_stock: true };
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/products/7/stock/" && init?.method === "POST") {
        return jsonResponse(updated);
      }
      return undefined;
    });

    await expect(updateProductStock(7, 2)).resolves.toEqual(updated);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/products/7/stock/");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(init?.body as string)).toEqual({ stock: 2 });
  });
});
