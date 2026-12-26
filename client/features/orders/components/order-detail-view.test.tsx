import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrderDetail } from "./order-detail-view";
import type { User } from "@/features/auth/types";
import type { Order } from "@/features/orders/types";
import { jsonResponse, mockAnonymousSession, mockFetch, renderWithClient } from "@/test/utils";

const { paramsMock, routerMock, searchParamsMock } = vi.hoisted(() => ({
  paramsMock: { id: "12" },
  routerMock: { replace: vi.fn(), push: vi.fn() },
  searchParamsMock: { current: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  useParams: () => paramsMock,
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

function mockSignedInWithOrder(
  onOrder: (url: string) => Response | undefined,
) {
  return mockFetch((url) => {
    if (url === "/api/auth/me") {
      return jsonResponse(buyer);
    }
    return onOrder(url);
  });
}

beforeEach(() => {
  paramsMock.id = "12";
  searchParamsMock.current = new URLSearchParams();
  routerMock.replace.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OrderDetail", () => {
  it("redirects anonymous visitors to the login page", async () => {
    mockAnonymousSession();
    const { container } = renderWithClient(<OrderDetail />);

    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/login"),
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the order, items, totals and shipping details", async () => {
    const fetchMock = mockSignedInWithOrder((url) =>
      url === "/api/orders/12" ? jsonResponse(order) : undefined,
    );
    renderWithClient(<OrderDetail />);

    expect(
      await screen.findByRole("heading", { name: "Order #12" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("Placed 21 Dec 2026")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const items = screen.getByRole("region", { name: "Items" });
    expect(
      within(items).getByRole("link", { name: "Fresh Apples (1kg)" }),
    ).toHaveAttribute("href", "/products/3");
    expect(
      within(items).queryByRole("link", { name: "Bananas (1kg)" }),
    ).not.toBeInTheDocument();
    expect(within(items).getByText("Bananas (1kg)")).toBeInTheDocument();
    expect(within(items).getByText("Qty 2 × ₹60")).toBeInTheDocument();
    expect(within(items).getByText("Qty 1 × ₹60")).toBeInTheDocument();
    expect(within(items).getByText("Confirmed")).toBeInTheDocument();
    expect(within(items).getByText("Shipped")).toBeInTheDocument();
    expect(within(items).getByText("₹120")).toBeInTheDocument();
    expect(within(items).getByText("₹60")).toBeInTheDocument();

    const summary = screen.getByRole("complementary", {
      name: "Order Summary",
    });
    expect(within(summary).getByText("₹180")).toBeInTheDocument();
    expect(within(summary).getByText("₹40")).toBeInTheDocument();
    expect(within(summary).getByText("₹220")).toBeInTheDocument();

    expect(screen.getByText("Asha Rao")).toBeInTheDocument();
    expect(screen.getByText("9876543210")).toBeInTheDocument();
    expect(
      screen.getByText("12 MG Road, Bengaluru 560001"),
    ).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "All orders" })).toHaveAttribute(
      "href",
      "/orders",
    );
    expect(
      screen.getByRole("link", { name: "Continue shopping" }),
    ).toHaveAttribute("href", "/products");

    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/orders/12",
    );
  });

  it("shows the success banner when arriving from checkout", async () => {
    searchParamsMock.current = new URLSearchParams("placed=1");
    mockSignedInWithOrder((url) =>
      url === "/api/orders/12" ? jsonResponse(order) : undefined,
    );
    renderWithClient(<OrderDetail />);

    const status = (
      await screen.findByText("Order placed successfully")
    ).closest('[role="status"]');
    expect(status).toHaveTextContent("Order placed successfully");
  });

  it("shows free delivery when the order had no delivery fee", async () => {
    mockSignedInWithOrder((url) =>
      url === "/api/orders/12"
        ? jsonResponse({ ...order, delivery_fee: "0.00", total: "180.00" })
        : undefined,
    );
    renderWithClient(<OrderDetail />);

    const summary = await screen.findByRole("complementary", {
      name: "Order Summary",
    });
    expect(within(summary).getByText("Free")).toBeInTheDocument();
    expect(within(summary).getAllByText("₹180")).toHaveLength(2);
  });

  it("shows not found for a missing or someone else's order", async () => {
    mockSignedInWithOrder((url) =>
      url === "/api/orders/12"
        ? jsonResponse({ detail: "Not found." }, 404)
        : undefined,
    );
    renderWithClient(<OrderDetail />);

    expect(
      await screen.findByRole("heading", { name: "Order not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to orders" })).toHaveAttribute(
      "href",
      "/orders",
    );
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("offers a retry when loading the order fails", async () => {
    let attempts = 0;
    mockSignedInWithOrder((url) => {
      if (url === "/api/orders/12") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(order);
      }
      return undefined;
    });
    renderWithClient(<OrderDetail />);

    expect(
      await screen.findByRole("heading", { name: "Could not load this order" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("heading", { name: "Order #12" }),
    ).toBeInTheDocument();
  });
});
