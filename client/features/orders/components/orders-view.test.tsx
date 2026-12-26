import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrdersView } from "./orders-view";
import type { User } from "@/features/auth/types";
import type { Paginated } from "@/shared/lib/api";
import type { Order } from "@/features/orders/types";
import { jsonResponse, mockAnonymousSession, mockFetch, renderWithClient } from "@/test/utils";

const { routerMock, searchParamsMock } = vi.hoisted(() => ({
  routerMock: { replace: vi.fn(), push: vi.fn() },
  searchParamsMock: { current: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  useSearchParams: () => searchParamsMock.current,
}));

const buyer: User = {
  id: 1,
  username: "alice",
  email: "alice@example.com",
  is_seller: false,
  is_staff: false,
  staff_permissions: [],
};

const order: Order = {
  id: 12,
  status: "pending",
  status_display: "Pending",
  subtotal: "180.00",
  delivery_fee: "40.00",
  total: "220.00",
  shipping_name: "Asha Rao",
  shipping_phone: "9876543210",
  shipping_address: "12 MG Road, Bengaluru 560001",
  created_at: "2026-12-21T10:00:00Z",
  items: [
    {
      id: 1,
      product: 3,
      product_name: "Fresh Apples (1kg)",
      image_url: "/media/products/apples.png",
      quantity: 2,
      price: "60.00",
      line_total: "120.00",
      status: "confirmed",
      status_display: "Confirmed",
    },
    {
      id: 2,
      product: null,
      product_name: "Bananas (1kg)",
      image_url: null,
      quantity: 1,
      price: "60.00",
      line_total: "60.00",
      status: "shipped",
      status_display: "Shipped",
    },
  ],
};

function page<T>(
  results: T[],
  extra: Partial<Paginated<T>> = {},
): Paginated<T> {
  return { count: results.length, next: null, previous: null, results, ...extra };
}

function mockSignedInWithOrders(
  onOrders: (url: string) => Response | undefined,
) {
  return mockFetch((url) => {
    if (url === "/api/auth/me") {
      return jsonResponse(buyer);
    }
    return onOrders(url);
  });
}

beforeEach(() => {
  routerMock.replace.mockClear();
  searchParamsMock.current = new URLSearchParams();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OrdersView", () => {
  it("redirects anonymous visitors to the login page", async () => {
    mockAnonymousSession();
    const { container } = renderWithClient(<OrdersView />);

    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/login"),
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("lists the buyer's orders with date, status, item count and total", async () => {
    mockSignedInWithOrders((url) =>
      url === "/api/orders" ? jsonResponse(page([order])) : undefined,
    );
    renderWithClient(<OrdersView />);

    expect(
      await screen.findByRole("heading", { name: "Your Orders" }),
    ).toBeInTheDocument();
    expect(screen.getByText("1 order")).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: "Order #12" }),
    ).toHaveAttribute("href", "/orders/12");
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("21 Dec 2026 · 3 items")).toBeInTheDocument();
    expect(screen.getByText("₹220")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View order" })).toHaveAttribute(
      "href",
      "/orders/12",
    );
  });

  it("paginates with previous and next links from the URL", async () => {
    searchParamsMock.current = new URLSearchParams("page=2");
    const fetchMock = mockSignedInWithOrders((url) =>
      url === "/api/orders?page=2"
        ? jsonResponse(
            page([order], {
              count: 25,
              next: "http://example.test/api/orders/?page=3",
              previous: "http://example.test/api/orders/?page=1",
            }),
          )
        : undefined,
    );
    renderWithClient(<OrdersView />);

    expect(await screen.findByText("Page 2")).toBeInTheDocument();
    expect(screen.getByText("25 orders")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/orders",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/orders?page=3",
    );
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/orders?page=2",
    );
  });

  it("shows an empty state with a way to browse products", async () => {
    mockSignedInWithOrders((url) =>
      url === "/api/orders" ? jsonResponse(page([])) : undefined,
    );
    renderWithClient(<OrdersView />);

    expect(await screen.findByText("No orders yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse products" })).toHaveAttribute(
      "href",
      "/products",
    );
  });

  it("offers a retry when loading orders fails", async () => {
    let attempts = 0;
    mockSignedInWithOrders((url) => {
      if (url === "/api/orders") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(page([order]));
      }
      return undefined;
    });
    renderWithClient(<OrdersView />);

    expect(
      await screen.findByText("Could not load your orders"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Order #12")).toBeInTheDocument();
  });

  it("hides the pagination controls when everything fits on one page", async () => {
    mockSignedInWithOrders((url) =>
      url === "/api/orders" ? jsonResponse(page([order])) : undefined,
    );
    renderWithClient(<OrdersView />);

    expect(await screen.findByText("Order #12")).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Pagination" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Previous" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Next" }),
    ).not.toBeInTheDocument();
  });

  it("disables Next on the last page while Previous links back", async () => {
    searchParamsMock.current = new URLSearchParams("page=2");
    mockSignedInWithOrders((url) =>
      url === "/api/orders?page=2"
        ? jsonResponse(
            page([order], {
              count: 25,
              next: null,
              previous: "http://example.test/api/orders/?page=1",
            }),
          )
        : undefined,
    );
    renderWithClient(<OrdersView />);

    expect(await screen.findByText("Page 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/orders",
    );
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(
      screen.queryByRole("link", { name: "Next" }),
    ).not.toBeInTheDocument();
  });

  it.each(["0", "abc", "-1"])(
    "falls back to page 1 for an invalid page param (%s)",
    async (value) => {
      searchParamsMock.current = new URLSearchParams(`page=${value}`);
      const fetchMock = mockSignedInWithOrders((url) =>
        url === "/api/orders" ? jsonResponse(page([order])) : undefined,
      );
      renderWithClient(<OrdersView />);

      expect(await screen.findByText("Order #12")).toBeInTheDocument();
      const urls = fetchMock.mock.calls.map(([url]) => String(url));
      expect(urls).toContain("/api/orders");
      expect(urls.some((url) => url.includes("page="))).toBe(false);
    },
  );

  it("offers a retry when loading the account fails", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(buyer);
      }
      if (url === "/api/orders") {
        return jsonResponse(page([order]));
      }
      return undefined;
    });
    renderWithClient(<OrdersView />);

    expect(
      await screen.findByRole("heading", {
        name: "Could not load your account",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Your Orders" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Order #12")).toBeInTheDocument();
  });

  it("shows an out-of-range page state with a link back to page 1", async () => {
    searchParamsMock.current = new URLSearchParams("page=9");
    mockSignedInWithOrders((url) =>
      url === "/api/orders?page=9"
        ? jsonResponse({ detail: "Invalid page." }, 404)
        : undefined,
    );
    renderWithClient(<OrdersView />);

    expect(
      await screen.findByText("No orders on this page"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to page 1" })).toHaveAttribute(
      "href",
      "/orders",
    );
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });
});
