import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductsView } from "@/components/products-view";
import type { Category, Paginated, Product } from "@/lib/catalog";
import { jsonResponse, mockFetch, renderWithClient } from "@/test-utils";

const { routerMock, searchParamsMock } = vi.hoisted(() => ({
  routerMock: { push: vi.fn(), replace: vi.fn() },
  searchParamsMock: { current: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  useSearchParams: () => searchParamsMock.current,
}));

const categories: Category[] = [
  { id: 1, name: "Fresh Produce", slug: "fresh-produce", product_count: 12 },
  { id: 2, name: "Fashion", slug: "fashion", product_count: 5 },
  { id: 4, name: "Home & Living", slug: "home-living", product_count: 3 },
];

const product: Product = {
  id: 7,
  name: "Ceramic Mug",
  description: "Hand painted mug",
  price: "299.00",
  stock: 12,
  is_low_stock: false,
  category: 4,
  category_name: "Home & Living",
  category_slug: "home-living",
  seller: 2,
  seller_username: "HomeEssentials",
  image_url: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function page<T>(
  results: T[],
  extra: Partial<Paginated<T>> = {},
): Paginated<T> {
  return { count: results.length, next: null, previous: null, results, ...extra };
}

beforeEach(() => {
  routerMock.push.mockClear();
  searchParamsMock.current = new URLSearchParams();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ProductsView", () => {
  it("renders the banner, products, chips and pagination from the URL", async () => {
    searchParamsMock.current = new URLSearchParams(
      "search=mug&category=home-living&page=2",
    );
    const fetchMock = mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url === "/api/products?category=home-living&search=mug&page=2") {
        return jsonResponse(
          page([product], {
            count: 25,
            next: "http://example.test/api/products/?page=3",
            previous: "http://example.test/api/products/?page=1",
          }),
        );
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(
      screen.getByRole("heading", { name: "Our Products" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Discover great products from local sellers"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("searchbox", { name: "Search products" }),
    ).toHaveValue("mug");
    expect(screen.getByText("Results for “mug”")).toBeInTheDocument();

    expect(await screen.findByText("Ceramic Mug")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/products?category=home-living&search=mug&page=2",
    );

    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute(
      "href",
      "/products?search=mug",
    );
    const activeChip = await screen.findByRole("link", {
      name: "Home & Living",
    });
    expect(activeChip).toHaveAttribute(
      "href",
      "/products?search=mug&category=home-living",
    );
    expect(activeChip).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Fashion" })).toHaveAttribute(
      "href",
      "/products?search=mug&category=fashion",
    );

    expect(
      screen.getByRole("checkbox", { name: /Home & Living/ }),
    ).toBeChecked();
    expect(screen.getByText("(3)")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /Fresh Produce/ }),
    ).not.toBeChecked();

    expect(
      screen.getByText("Showing 21–21 of 25 products"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Sort by")).toHaveValue("");
    expect(screen.getByText("Page 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/products?search=mug&category=home-living",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/products?search=mug&category=home-living&page=3",
    );
    expect(screen.getByRole("link", { name: "Clear All" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("submits a search, keeping the category and resetting the page", async () => {
    searchParamsMock.current = new URLSearchParams("category=fashion&page=2");
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url.startsWith("/api/products")) {
        return jsonResponse(page([product]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(await screen.findByText("Ceramic Mug")).toBeInTheDocument();
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search products" }),
      { target: { value: "shirt" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(routerMock.push).toHaveBeenCalledWith(
      "/products?search=shirt&category=fashion",
    );
  });

  it("toggles category checkboxes in the URL and resets the page", async () => {
    searchParamsMock.current = new URLSearchParams(
      "search=mug&category=fashion&page=2",
    );
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url.startsWith("/api/products")) {
        return jsonResponse(page([product]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    fireEvent.click(
      await screen.findByRole("checkbox", { name: /Fresh Produce/ }),
    );
    expect(routerMock.push).toHaveBeenCalledWith(
      "/products?search=mug&category=fashion%2Cfresh-produce",
    );

    fireEvent.click(screen.getByRole("checkbox", { name: /Fashion/ }));
    expect(routerMock.push).toHaveBeenLastCalledWith(
      "/products?search=mug",
    );
  });

  it("filters by the price range radios and sends min/max price", async () => {
    searchParamsMock.current = new URLSearchParams("min_price=101&max_price=500");
    const fetchMock = mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url === "/api/products?min_price=101&max_price=500") {
        return jsonResponse(page([product]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(await screen.findByText("Ceramic Mug")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/products?min_price=101&max_price=500",
    );
    expect(screen.getByRole("radio", { name: "₹101 – ₹500" })).toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: "₹0 – ₹100" }));
    expect(routerMock.push).toHaveBeenCalledWith(
      "/products?min_price=0&max_price=100",
    );

    fireEvent.click(screen.getByRole("radio", { name: "Any Price" }));
    expect(routerMock.push).toHaveBeenLastCalledWith("/products");
  });

  it("filters by in-stock availability and sends in_stock", async () => {
    searchParamsMock.current = new URLSearchParams("category=fashion");
    const fetchMock = mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url.startsWith("/api/products")) {
        return jsonResponse(page([product]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    const inStock = await screen.findByRole("checkbox", {
      name: "In Stock Only",
    });
    expect(inStock).not.toBeChecked();
    fireEvent.click(inStock);

    expect(routerMock.push).toHaveBeenCalledWith(
      "/products?category=fashion&in_stock=true",
    );
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/products?category=fashion",
    );
  });

  it("reads in-stock from the URL and sends in_stock=true", async () => {
    searchParamsMock.current = new URLSearchParams("in_stock=true");
    const fetchMock = mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url === "/api/products?in_stock=true") {
        return jsonResponse(page([product]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(
      await screen.findByRole("checkbox", { name: "In Stock Only" }),
    ).toBeChecked();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/products?in_stock=true",
    );
  });

  it("changes the sort order in the URL", async () => {
    searchParamsMock.current = new URLSearchParams("category=fashion");
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url.startsWith("/api/products") || url === "/api/products?category=fashion") {
        return jsonResponse(page([product]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    const sort = screen.getByLabelText("Sort by");
    expect(sort).toHaveValue("");
    fireEvent.change(sort, { target: { value: "price" } });
    expect(routerMock.push).toHaveBeenCalledWith(
      "/products?category=fashion&ordering=price",
    );
  });

  it("shows the requested ordering and filters a seller with a clear link", async () => {
    searchParamsMock.current = new URLSearchParams(
      "seller=FreshMart&category=fashion&search=mug&ordering=-price",
    );
    const fetchMock = mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (
        url ===
        "/api/products?category=fashion&search=mug&seller=FreshMart&ordering=-price"
      ) {
        return jsonResponse(page([product]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(await screen.findByText("Ceramic Mug")).toBeInTheDocument();
    expect(screen.getByLabelText("Sort by")).toHaveValue("-price");
    expect(screen.getByText("Seller: FreshMart")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Remove seller filter" }),
    ).toHaveAttribute(
      "href",
      "/products?search=mug&category=fashion&ordering=-price",
    );
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/products?category=fashion&search=mug&seller=FreshMart&ordering=-price",
    );
  });

  it("keeps multiple categories active on chips and lets a chip pick one", async () => {
    searchParamsMock.current = new URLSearchParams(
      "category=fashion,home-living",
    );
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url.startsWith("/api/products")) {
        return jsonResponse(page([product]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(await screen.findByText("Ceramic Mug")).toBeInTheDocument();
    const fashionChip = screen.getByRole("link", { name: "Fashion" });
    expect(fashionChip).toHaveAttribute("aria-current", "page");
    expect(fashionChip).toHaveAttribute("href", "/products?category=fashion");
    const livingChip = screen.getByRole("link", { name: "Home & Living" });
    expect(livingChip).toHaveAttribute("aria-current", "page");
    expect(livingChip).toHaveAttribute(
      "href",
      "/products?category=home-living",
    );
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute(
      "href",
      "/products",
    );

    fireEvent.pointerDown(screen.getByRole("button", { name: /more/i }), {
      button: 0,
      pointerType: "mouse",
    });
    expect(
      await screen.findByRole("menuitem", { name: "All products" }),
    ).toHaveAttribute("href", "/products");
  });

  it("shows honest rating, seller promo and out-of-stock states", async () => {
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url === "/api/products") {
        return jsonResponse(page([{ ...product, stock: 0 }]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(await screen.findAllByText("Out of stock")).toHaveLength(2);
    expect(
      screen.getByText("No ratings yet. Reviews are coming soon."),
    ).toBeInTheDocument();

    const rating = screen.getByRole("group", { name: "Rating" });
    expect(within(rating).queryByRole("radio")).not.toBeInTheDocument();

    expect(screen.getByText("Become a Seller")).toBeInTheDocument();
    expect(
      screen.getByText("Start your online store with Bazaar"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Register Now" })).toHaveAttribute(
      "href",
      "/become-seller",
    );
  });

  it("shows an empty state with a way to clear filters", async () => {
    searchParamsMock.current = new URLSearchParams("search=zzz");
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url.startsWith("/api/products")) {
        return jsonResponse(page([]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(await screen.findByText("No products found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("shows an out-of-range page state with a link back to page 1", async () => {
    searchParamsMock.current = new URLSearchParams(
      "search=mug&category=home-living&page=9",
    );
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url.startsWith("/api/products")) {
        return jsonResponse({ detail: "Invalid page." }, 404);
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(
      await screen.findByText("No products on this page"),
    ).toBeInTheDocument();
    expect(screen.getByText("That page doesn’t exist.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to page 1" })).toHaveAttribute(
      "href",
      "/products?search=mug&category=home-living",
    );
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("treats a 404 on page 1 as a load error, not an out-of-range page", async () => {
    searchParamsMock.current = new URLSearchParams();
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url.startsWith("/api/products")) {
        return jsonResponse({ detail: "Not found." }, 404);
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(
      await screen.findByText("Could not load products"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(
      screen.queryByText("No products on this page"),
    ).not.toBeInTheDocument();
  });

  it("offers a retry when loading products fails", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/categories") {
        return jsonResponse(page(categories));
      }
      if (url.startsWith("/api/products")) {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(page([product]));
      }
      return undefined;
    });
    renderWithClient(<ProductsView />);

    expect(
      await screen.findByText("Could not load products"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Ceramic Mug")).toBeInTheDocument();
  });
});
