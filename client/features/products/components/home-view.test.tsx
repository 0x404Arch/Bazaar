import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeView } from "./home-view";
import type { Category, Product } from "@/features/products/types";
import type { Paginated } from "@/shared/lib/api";
import { jsonResponse, mockFetch, renderWithClient } from "@/test/utils";

const categories: Category[] = [
  { id: 1, name: "Fresh Produce", slug: "fresh-produce", product_count: 2 },
  { id: 2, name: "Groceries", slug: "groceries", product_count: 1 },
  { id: 3, name: "Fashion", slug: "fashion", product_count: 1 },
  { id: 4, name: "Home & Living", slug: "home-living", product_count: 1 },
  { id: 5, name: "Electronics", slug: "electronics", product_count: 1 },
  { id: 6, name: "Beauty & Care", slug: "beauty-care", product_count: 0 },
  { id: 7, name: "Sports", slug: "sports", product_count: 1 },
];

function makeProduct(id: number, name: string, price = "120.00"): Product {
  return {
    id,
    name,
    description: "Fresh and local",
    price,
    stock: 10,
    is_low_stock: false,
    category: 1,
    category_name: "Fresh Produce",
    category_slug: "fresh-produce",
    seller: 2,
    seller_username: "FreshMart",
    image_url: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function page<T>(results: T[]): Paginated<T> {
  return { count: results.length, next: null, previous: null, results };
}

function mockHome(products: Product[]) {
  return mockFetch((url) => {
    if (url === "/api/categories") {
      return jsonResponse(page(categories));
    }
    if (url === "/api/products") {
      return jsonResponse(page(products));
    }
    return undefined;
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HomeView", () => {
  it("renders the hero, category tiles and trust strip", async () => {
    mockHome([]);
    renderWithClient(<HomeView />);

    expect(
      screen.getByRole("heading", { name: "Local Markets. Online." }),
    ).toBeInTheDocument();
    const hero = screen.getByRole("region", { name: "Local Markets. Online." });
    expect(hero).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "A shopper browsing a neighborhood market with shopping bags.",
      }),
    ).toHaveAttribute("src", expect.stringContaining("hero-background.png"));
    expect(screen.getByRole("link", { name: "Shop Now" })).toHaveAttribute(
      "href",
      "/products",
    );

    expect(
      await screen.findByRole("link", { name: "Fresh Produce" }),
    ).toHaveAttribute("href", "/products?category=fresh-produce");
    expect(screen.getByRole("link", { name: "Home & Living" })).toHaveAttribute(
      "href",
      "/products?category=home-living",
    );
    expect(screen.getByRole("link", { name: "More" })).toHaveAttribute(
      "href",
      "/products",
    );

    expect(screen.getByText("Fast & Reliable Delivery")).toBeInTheDocument();
    expect(
      screen.getByText("Secure Checkout · Cash on Delivery"),
    ).toBeInTheDocument();
    expect(screen.getByText("Support Local Businesses")).toBeInTheDocument();
    expect(screen.getByText("Help & Contact")).toBeInTheDocument();
  });

  it("shows at most eight products in Top Picks", async () => {
    const products = Array.from({ length: 9 }, (_, index) =>
      makeProduct(index + 1, `Product ${index + 1}`, "1999.00"),
    );
    mockHome(products);
    renderWithClient(<HomeView />);

    expect(await screen.findByText("Product 1")).toBeInTheDocument();
    expect(screen.getByText("Product 8")).toBeInTheDocument();
    expect(screen.queryByText("Product 9")).not.toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Product 1" })).toHaveAttribute(
      "href",
      "/products/1",
    );
    expect(
      screen.getAllByRole("button", { name: /^Add .+ to cart$/ }),
    ).toHaveLength(8);

    expect(screen.getAllByText("₹1,999")).toHaveLength(8);
    expect(screen.getAllByText("by FreshMart")).toHaveLength(8);
    expect(screen.getByRole("link", { name: "View All" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("renders the hero banner, category tiles and promo banners", async () => {
    mockHome([]);
    renderWithClient(<HomeView />);

    expect(
      screen.getByRole("img", {
        name: "A shopper browsing a neighborhood market with shopping bags.",
      }),
    ).toHaveAttribute("src", expect.stringContaining("hero-background.png"));
    expect(screen.getByRole("link", { name: "Shop Now" })).toHaveAttribute(
      "href",
      "/products",
    );

    const freshProduce = await screen.findByRole("link", {
      name: "Fresh Produce",
    });
    expect(freshProduce.querySelector("img")?.getAttribute("src")).toContain(
      "fresh-produce",
    );

    expect(screen.getByText("Fresh & Healthy Produce")).toBeInTheDocument();
    expect(screen.getByText("From Local Farmers")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Fresh greens and tomatoes from local farmers",
      }),
    ).toHaveAttribute("src", expect.stringContaining("promo-produce.jpg"));
    expect(screen.getByRole("link", { name: "Shop Fresh" })).toHaveAttribute(
      "href",
      "/products?category=fresh-produce",
    );

    expect(screen.getByText("Trendy Fashion Local Styles")).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "A rack of colourful clothing from local sellers",
      }),
    ).toHaveAttribute("src", expect.stringContaining("promo-fashion.jpg"));
    expect(screen.getByRole("link", { name: "Shop Fashion" })).toHaveAttribute(
      "href",
      "/products?category=fashion",
    );
  });

  it("shows an empty message when there are no products", async () => {
    mockHome([]);
    renderWithClient(<HomeView />);

    expect(
      await screen.findByText("No products yet. Check back soon."),
    ).toBeInTheDocument();
  });

  it("shows error states with retry buttons", async () => {
    let productAttempts = 0;
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse({ detail: "boom" }, 500);
      }
      if (url === "/api/products") {
        productAttempts += 1;
        return productAttempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(page([makeProduct(1, "Fresh Apples")]));
      }
      return undefined;
    });
    renderWithClient(<HomeView />);

    expect(
      await screen.findByText("Could not load categories."),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Could not load products."),
    ).toBeInTheDocument();

    const topPicks = screen.getByRole("region", { name: "Top Picks" });
    fireEvent.click(
      within(topPicks).getByRole("button", { name: "Try again" }),
    );

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
  });
});
