import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SellerInventoryView } from "./seller-inventory-view";
import type { User } from "@/features/auth/types";
import type { Paginated } from "@/shared/lib/api";
import type { Product } from "@/features/products/types";
import { jsonResponse, mockAnonymousSession, mockFetch, renderWithClient } from "@/test/utils";

const seller: User = {
  id: 2,
  username: "FreshMart",
  email: "fresh@example.com",
  is_seller: true,
  is_staff: false,
  staff_permissions: [],
};

const buyer: User = { ...seller, is_seller: false };

const apple: Product = {
  id: 7,
  name: "Fresh Apples",
  description: "Crisp apples from the farm",
  price: "120.00",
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

const banana: Product = {
  ...apple,
  id: 8,
  name: "Market Bananas",
  price: "60.00",
  stock: 4,
  is_low_stock: true,
};

const cherries: Product = {
  ...apple,
  id: 9,
  name: "Sweet Cherries",
  stock: 0,
  is_low_stock: true,
};

function page<T>(
  results: T[],
  extra: Partial<Paginated<T>> = {},
): Paginated<T> {
  return { count: results.length, next: null, previous: null, results, ...extra };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SellerInventoryView", () => {
  it("prompts anonymous visitors to sign in", async () => {
    mockAnonymousSession();
    renderWithClient(<SellerInventoryView />);

    expect(
      await screen.findByText("Sign in to use seller tools"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("explains to buyers that only sellers can use seller tools", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(buyer) : undefined,
    );
    renderWithClient(<SellerInventoryView />);

    expect(
      await screen.findByText("Only sellers can use seller tools"),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Low stock only"),
    ).not.toBeInTheDocument();
  });

  it("lets vendor staff with manage_products manage inventory", async () => {
    const staff: User = {
      ...buyer,
      staff_permissions: ["manage_products"],
    };
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(staff);
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(page([apple]));
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Stock for Fresh Apples"),
    ).toBeInTheDocument();
  });

  it("explains to vendor staff without manage_products that they lack access", async () => {
    const staff: User = {
      ...buyer,
      staff_permissions: ["manage_orders"],
    };
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(staff) : undefined,
    );
    renderWithClient(<SellerInventoryView />);

    expect(
      await screen.findByText("You don't have access to this section"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "How to become a seller" }),
    ).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).startsWith("/api/products/mine"),
      ),
    ).toBe(false);
  });

  it("offers a retry when the seller account fails to load", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(seller);
      }
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(page([apple]));
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(
      await screen.findByText("Could not load your account"),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Low stock only"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
  });

  it("shows a loading skeleton while inventory loads", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        return new Promise<Response>(() => undefined);
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(
      await screen.findByText("Loading your inventory…"),
    ).toBeInTheDocument();
  });

  it("shows stock levels and low-stock or out-of-stock badges", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(page([apple, banana, cherries]));
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    expect(screen.getByText("Market Bananas")).toBeInTheDocument();
    expect(screen.getByText("Sweet Cherries")).toBeInTheDocument();
    expect(screen.getByText("10 in stock")).toBeInTheDocument();
    expect(screen.getByText("4 in stock")).toBeInTheDocument();
    expect(screen.getByText("0 in stock")).toBeInTheDocument();
    expect(screen.getByText("Low stock")).toBeInTheDocument();
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
    expect(screen.getByText("3 products · lowest stock first")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Low stock only" })).not.toBeChecked();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/products/mine?ordering=stock",
    );
  });

  it("filters to low-stock products only", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(page([apple, banana, cherries]));
      }
      if (url === "/api/products/mine?low_stock=true&ordering=stock") {
        return jsonResponse(page([banana, cherries]));
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Low stock only" }));

    expect(await screen.findByText("Market Bananas")).toBeInTheDocument();
    expect(screen.queryByText("Fresh Apples")).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url]) => url === "/api/products/mine?low_stock=true&ordering=stock",
      ),
    ).toBe(true);
  });

  it("updates stock inline and shows the updated state", async () => {
    let stock = 10;
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(
          page([{ ...apple, stock, is_low_stock: stock <= 5 }]),
        );
      }
      if (url === "/api/products/7/stock/" && init?.method === "POST") {
        const body = JSON.parse(init.body as string) as { stock: number };
        stock = body.stock;
        return jsonResponse({ ...apple, stock, is_low_stock: stock <= 5 });
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    const input = screen.getByLabelText("Stock for Fresh Apples");
    expect(input).toHaveValue(10);

    fireEvent.change(input, { target: { value: "3" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Save stock for Fresh Apples" }),
    );

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/products/7/stock/" && init?.method === "POST",
      );
      expect(call).toBeDefined();
      expect(JSON.parse(call?.[1]?.body as string)).toEqual({ stock: 3 });
      expect((call?.[1]?.headers as Headers).get("Content-Type")).toBe(
        "application/json",
      );
    });

    expect(await screen.findByText("Stock updated")).toBeInTheDocument();
    expect(await screen.findByText("3 in stock")).toBeInTheDocument();
    expect(screen.getByText("Low stock")).toBeInTheDocument();
    expect(input).toHaveValue(3);
  });

  it("validates the stock value before sending a request", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(page([apple]));
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    const input = screen.getByLabelText("Stock for Fresh Apples");
    fireEvent.change(input, { target: { value: "-1" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Save stock for Fresh Apples" }),
    );

    expect(
      await screen.findByText("Enter a whole number of items (0 or more)."),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/products/7/stock/"),
    ).toBe(false);
  });

  it("shows the server error when updating stock fails", async () => {
    mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(page([apple]));
      }
      if (url === "/api/products/7/stock/" && init?.method === "POST") {
        return jsonResponse(
          { stock: ["Ensure this value is greater than or equal to 0."] },
          400,
        );
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Stock for Fresh Apples"), {
      target: { value: "5" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save stock for Fresh Apples" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Ensure this value is greater than or equal to 0.",
    );
  });

  it("pages through inventory", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(
          page([apple], {
            count: 2,
            next: "http://example.test/api/products/mine/?ordering=stock&page=2",
          }),
        );
      }
      if (url === "/api/products/mine?ordering=stock&page=2") {
        return jsonResponse(
          page([banana], {
            count: 2,
            previous:
              "http://example.test/api/products/mine/?ordering=stock",
          }),
        );
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Pagination" });
    expect(within(nav).getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(within(nav).getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Market Bananas")).toBeInTheDocument();
    expect(screen.getByText("Page 2")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/products/mine?ordering=stock&page=2",
    );
  });

  it("shows an empty low-stock state with a way to show all products", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(page([apple]));
      }
      if (url === "/api/products/mine?low_stock=true&ordering=stock") {
        return jsonResponse(page([]));
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Low stock only" }));

    expect(
      await screen.findByText("No low-stock products"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Show all products" }),
    );
    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
  });

  it("offers a retry when loading inventory fails", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(page([apple]));
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(
      await screen.findByText("Could not load your inventory"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
  });

  it("offers a way back when the requested page does not exist", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/products/mine?ordering=stock") {
        return jsonResponse(
          page([apple], {
            count: 21,
            next: "http://example.test/api/products/mine/?ordering=stock&page=2",
          }),
        );
      }
      if (url === "/api/products/mine?ordering=stock&page=2") {
        return jsonResponse({ detail: "Invalid page." }, 404);
      }
      return undefined;
    });
    renderWithClient(<SellerInventoryView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(
      await screen.findByText("No products on this page"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to page 1" }));
    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
  });
});
