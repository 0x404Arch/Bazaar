import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SellerOrdersView } from "./seller-orders-view";
import type { User } from "@/features/auth/types";
import type { Paginated } from "@/shared/lib/api";
import type { SellerOrder } from "@/features/orders/types";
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

const sellerOrder: SellerOrder = {
  id: 12,
  status: "pending",
  status_display: "Pending",
  created_at: "2026-12-21T10:00:00Z",
  shipping_name: "Asha Rao",
  shipping_phone: "9876543210",
  shipping_address: "12 MG Road, Bengaluru 560001",
  item_total: "180.00",
  items: [
    {
      id: 1,
      product: 3,
      product_name: "Fresh Apples (1kg)",
      image_url: "/media/products/apples.png",
      quantity: 2,
      price: "60.00",
      line_total: "120.00",
      status: "pending",
      status_display: "Pending",
    },
    {
      id: 2,
      product: null,
      product_name: "Bananas (1kg)",
      image_url: null,
      quantity: 1,
      price: "60.00",
      line_total: "60.00",
      status: "confirmed",
      status_display: "Confirmed",
    },
  ],
};

const statusDisplays: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

function makeOrder(id: number, status: string): SellerOrder {
  const display = statusDisplays[status] ?? status;
  return {
    ...sellerOrder,
    id,
    status,
    status_display: display,
    items: [
      {
        ...sellerOrder.items[0],
        id: id * 10 + 1,
        status: "pending",
        status_display: "Pending",
      },
    ],
  };
}

function page<T>(
  results: T[],
  extra: Partial<Paginated<T>> = {},
): Paginated<T> {
  return { count: results.length, next: null, previous: null, results, ...extra };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SellerOrdersView", () => {
  it("prompts anonymous visitors to sign in", async () => {
    mockAnonymousSession();
    renderWithClient(<SellerOrdersView />);

    expect(
      await screen.findByText("Sign in to use seller tools"),
    ).toBeInTheDocument();
  });

  it("explains to buyers that only sellers can use seller tools", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(buyer) : undefined,
    );
    renderWithClient(<SellerOrdersView />);

    expect(
      await screen.findByText("Only sellers can use seller tools"),
    ).toBeInTheDocument();
  });

  it("lets vendor staff with manage_orders view and update orders", async () => {
    const staff: User = {
      ...buyer,
      staff_permissions: ["manage_orders"],
    };
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(staff);
      if (url === "/api/seller/orders") {
        return jsonResponse(page([makeOrder(12, "pending")]));
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    expect(
      await screen.findByRole("article", { name: "Order #12" }),
    ).toBeInTheDocument();
  });

  it("explains to vendor staff without manage_orders that they lack access", async () => {
    const staff: User = {
      ...buyer,
      staff_permissions: ["manage_products"],
    };
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(staff) : undefined,
    );
    renderWithClient(<SellerOrdersView />);

    expect(
      await screen.findByText("You don't have access to this section"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "How to become a seller" }),
    ).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/seller/orders"),
    ).toBe(false);
  });

  it("shows a loading skeleton while orders load", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") {
        return new Promise<Response>(() => undefined);
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    expect(await screen.findByText("Loading orders…")).toBeInTheDocument();
  });

  it("lists orders with shipping, items, totals and status badges", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") return jsonResponse(page([sellerOrder]));
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    const article = await screen.findByRole("article", {
      name: "Order #12",
    });
    expect(within(article).getByText("21 Dec 2026 · 3 items")).toBeInTheDocument();
    expect(within(article).getAllByText("Pending")).toHaveLength(2);
    expect(within(article).getByText("Confirmed")).toBeInTheDocument();

    expect(
      within(article).getByRole("link", { name: "Fresh Apples (1kg)" }),
    ).toHaveAttribute("href", "/products/3");
    expect(
      within(article).queryByRole("link", { name: "Bananas (1kg)" }),
    ).not.toBeInTheDocument();
    expect(within(article).getByText("Bananas (1kg)")).toBeInTheDocument();
    expect(within(article).getByText("Qty 2 × ₹60")).toBeInTheDocument();
    expect(within(article).getByText("Qty 1 × ₹60")).toBeInTheDocument();
    expect(within(article).getByText("₹120")).toBeInTheDocument();
    expect(within(article).getByText("₹60")).toBeInTheDocument();

    expect(within(article).getByText("Asha Rao")).toBeInTheDocument();
    expect(within(article).getByText("9876543210")).toBeInTheDocument();
    expect(
      within(article).getByText("12 MG Road, Bengaluru 560001"),
    ).toBeInTheDocument();
    expect(within(article).getByText("Your items total")).toBeInTheDocument();
    expect(within(article).getByText("₹180")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/seller/orders",
    );
  });

  it("offers only the legal next status actions for each status", async () => {
    const orders = [
      makeOrder(1, "pending"),
      makeOrder(2, "confirmed"),
      makeOrder(3, "shipped"),
      makeOrder(4, "delivered"),
      makeOrder(5, "cancelled"),
    ];
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") return jsonResponse(page(orders));
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    const pending = await screen.findByRole("article", {
      name: "Order #1",
    });
    expect(
      within(pending)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Confirm", "Cancel"]);

    const confirmed = screen.getByRole("article", { name: "Order #2" });
    expect(
      within(confirmed)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Mark shipped", "Cancel"]);

    const shipped = screen.getByRole("article", { name: "Order #3" });
    expect(
      within(shipped)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Mark delivered"]);

    expect(
      within(screen.getByRole("article", { name: "Order #4" })).queryAllByRole(
        "button",
      ),
    ).toHaveLength(0);
    expect(
      within(screen.getByRole("article", { name: "Order #5" })).queryAllByRole(
        "button",
      ),
    ).toHaveLength(0);
  });

  it("updates an order status and refreshes the list", async () => {
    let status = "pending";
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") {
        return jsonResponse(page([makeOrder(12, status)]));
      }
      if (url === "/api/seller/orders/12/status/" && init?.method === "POST") {
        const body = JSON.parse(init.body as string) as { status: string };
        status = body.status;
        return jsonResponse(makeOrder(12, status));
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    const article = await screen.findByRole("article", {
      name: "Order #12",
    });
    fireEvent.click(within(article).getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/seller/orders/12/status/" && init?.method === "POST",
      );
      expect(call).toBeDefined();
      expect(JSON.parse(call?.[1]?.body as string)).toEqual({
        status: "confirmed",
      });
    });

    await waitFor(() =>
      expect(
        within(screen.getByRole("article", { name: "Order #12" })).getByRole(
          "button",
          { name: "Mark shipped" },
        ),
      ).toBeInTheDocument(),
    );
    const updated = screen.getByRole("article", { name: "Order #12" });
    expect(within(updated).getByText("Confirmed")).toBeInTheDocument();
    expect(within(updated).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("sends cancelled when the seller cancels an order", async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") {
        return jsonResponse(page([makeOrder(12, "pending")]));
      }
      if (url === "/api/seller/orders/12/status/" && init?.method === "POST") {
        return jsonResponse(makeOrder(12, "cancelled"));
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    const article = await screen.findByRole("article", {
      name: "Order #12",
    });
    fireEvent.click(within(article).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/seller/orders/12/status/" && init?.method === "POST",
      );
      expect(JSON.parse(call?.[1]?.body as string)).toEqual({
        status: "cancelled",
      });
    });
  });

  it("shows the server detail when a status change fails", async () => {
    mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") {
        return jsonResponse(page([makeOrder(12, "pending")]));
      }
      if (url === "/api/seller/orders/12/status/" && init?.method === "POST") {
        return jsonResponse(
          { detail: "Cannot change status from pending to shipped." },
          400,
        );
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    const article = await screen.findByRole("article", {
      name: "Order #12",
    });
    fireEvent.click(within(article).getByRole("button", { name: "Confirm" }));

    const alert = await within(article).findByRole("alert");
    expect(alert).toHaveTextContent(
      "Cannot change status from pending to shipped.",
    );
    expect(
      within(article).getByRole("button", { name: "Confirm" }),
    ).toBeEnabled();
  });

  it("shows a fallback error when the status request fails", async () => {
    mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") {
        return jsonResponse(page([makeOrder(12, "pending")]));
      }
      if (url === "/api/seller/orders/12/status/" && init?.method === "POST") {
        throw new Error("network down");
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    const article = await screen.findByRole("article", {
      name: "Order #12",
    });
    fireEvent.click(within(article).getByRole("button", { name: "Confirm" }));

    expect(await within(article).findByRole("alert")).toHaveTextContent(
      "Could not update the order status. Please try again.",
    );
  });

  it("filters orders by status", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") {
        return jsonResponse(page([makeOrder(12, "pending")]));
      }
      if (url === "/api/seller/orders?status=delivered") {
        return jsonResponse(page([makeOrder(15, "delivered")]));
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    expect(
      await screen.findByRole("article", { name: "Order #12" }),
    ).toBeInTheDocument();
    const filters = screen.getByRole("group", { name: "Filter by status" });
    fireEvent.click(within(filters).getByRole("button", { name: "Delivered" }));

    expect(
      await screen.findByRole("article", { name: "Order #15" }),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url]) => url === "/api/seller/orders?status=delivered",
      ),
    ).toBe(true);
    expect(
      within(screen.getByRole("group", { name: "Filter by status" })).getByRole(
        "button",
        { name: "Delivered" },
      ),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("shows an empty state when there are no orders", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") return jsonResponse(page([]));
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    expect(await screen.findByText("No orders yet")).toBeInTheDocument();
  });

  it("offers a retry when loading orders fails", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(page([makeOrder(12, "pending")]));
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    expect(
      await screen.findByText("Could not load your orders"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("article", { name: "Order #12" }),
    ).toBeInTheDocument();
  });

  it("pages through orders", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") {
        return jsonResponse(
          page([makeOrder(12, "pending")], {
            count: 2,
            next: "http://example.test/api/seller/orders/?page=2",
          }),
        );
      }
      if (url === "/api/seller/orders?page=2") {
        return jsonResponse(
          page([makeOrder(21, "shipped")], {
            count: 2,
            previous: "http://example.test/api/seller/orders/",
          }),
        );
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    expect(
      await screen.findByRole("article", { name: "Order #12" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(
      await screen.findByRole("article", { name: "Order #21" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Page 2")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/seller/orders?page=2",
    );
  });

  it("offers a way back when the requested page does not exist", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/orders") {
        return jsonResponse(
          page([makeOrder(12, "pending")], {
            count: 21,
            next: "http://example.test/api/seller/orders/?page=2",
          }),
        );
      }
      if (url === "/api/seller/orders?page=2") {
        return jsonResponse({ detail: "Invalid page." }, 404);
      }
      return undefined;
    });
    renderWithClient(<SellerOrdersView />);

    expect(
      await screen.findByRole("article", { name: "Order #12" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(
      await screen.findByText("No orders on this page"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to page 1" }));
    expect(
      await screen.findByRole("article", { name: "Order #12" }),
    ).toBeInTheDocument();
  });
});
