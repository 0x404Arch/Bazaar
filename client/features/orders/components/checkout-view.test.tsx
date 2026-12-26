import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartView } from "@/features/cart/components/cart-view";
import { CheckoutView } from "./checkout-view";
import type { User } from "@/features/auth/types";
import { useCartStore } from "@/features/cart/store";
import type { CartItem } from "@/features/cart/types";
import type { DeliverySettings, Order } from "@/features/orders/types";
import { jsonResponse, mockAnonymousSession, mockFetch, renderWithClient } from "@/test/utils";

const { routerMock } = vi.hoisted(() => ({
  routerMock: { replace: vi.fn(), push: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

const buyer: User = {
  id: 1,
  username: "alice",
  email: "alice@example.com",
  is_seller: false,
  is_staff: false,
  staff_permissions: [],
};

const apple: CartItem = {
  productId: 3,
  name: "Fresh Apples (1kg)",
  price: "120.00",
  imageUrl: "/media/products/apples.png",
  sellerUsername: "FreshMart",
  stock: 5,
  quantity: 2,
};

const order: Order = {
  id: 12,
  status: "pending",
  status_display: "Pending",
  subtotal: "240.00",
  delivery_fee: "40.00",
  total: "280.00",
  shipping_name: "Asha Rao",
  shipping_phone: "9876543210",
  shipping_address: "12 MG Road, Bengaluru 560001",
  created_at: "2026-12-21T10:00:00Z",
  items: [],
};

const settings: DeliverySettings = {
  delivery_fee: "40.00",
  free_delivery_above: "500.00",
};

function fillForm() {
  fireEvent.change(screen.getByLabelText("Full name"), {
    target: { value: "Asha Rao" },
  });
  fireEvent.change(screen.getByLabelText("Phone"), {
    target: { value: "9876543210" },
  });
  fireEvent.change(screen.getByLabelText("Delivery address"), {
    target: { value: "12 MG Road, Bengaluru 560001" },
  });
}

function mockSignedInWithOrders(
  onOrders: (
    url: string,
    init?: RequestInit,
  ) => Response | Promise<Response> | undefined,
  onDeliverySettings: () => Response | Promise<Response> = () =>
    jsonResponse(settings),
) {
  return mockFetch((url, init) => {
    if (url === "/api/auth/me") {
      return jsonResponse(buyer);
    }
    if (url === "/api/delivery-settings") {
      return onDeliverySettings();
    }
    return onOrders(url, init);
  });
}

beforeEach(() => {
  routerMock.replace.mockClear();
  useCartStore.setState({ items: [apple] });
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
});

afterEach(() => {
  useCartStore.setState({ items: [] });
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
  vi.unstubAllGlobals();
});

describe("CheckoutView", () => {
  it("redirects anonymous visitors to the login page", async () => {
    mockAnonymousSession();
    const { container } = renderWithClient(<CheckoutView />);

    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/login"),
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the shipping form, COD payment and the order summary", async () => {
    mockSignedInWithOrders(() => undefined);
    renderWithClient(<CheckoutView />);

    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Full name")).toHaveAttribute(
      "autocomplete",
      "name",
    );
    expect(screen.getByLabelText("Phone")).toHaveAttribute(
      "autocomplete",
      "tel",
    );
    expect(screen.getByLabelText("Delivery address")).toHaveAttribute(
      "autocomplete",
      "street-address",
    );

    expect(
      screen.getByRole("radio", { name: /Cash on Delivery/ }),
    ).toBeChecked();
    expect(
      screen.getByText(/No online payment is taken now/),
    ).toBeInTheDocument();

    const summary = screen.getByRole("complementary", {
      name: "Order Summary",
    });
    expect(within(summary).getByText("Fresh Apples (1kg)")).toBeInTheDocument();
    expect(within(summary).getAllByText("₹240")).toHaveLength(2);
    expect(within(summary).getByText("₹40")).toBeInTheDocument();
    expect(within(summary).getByText("₹280")).toBeInTheDocument();
  });

  it("shows inline validation errors for blank fields and does not submit", async () => {
    const fetchMock = mockSignedInWithOrders(() => undefined);
    renderWithClient(<CheckoutView />);

    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    expect(screen.getByText("Enter your full name.")).toBeInTheDocument();
    expect(screen.getByText("Enter your phone number.")).toBeInTheDocument();
    expect(screen.getByText("Enter your delivery address.")).toBeInTheDocument();

    const name = screen.getByLabelText("Full name");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAttribute(
      "aria-describedby",
      "checkout-shipping_name-error",
    );
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/orders"),
    ).toBe(false);

    fireEvent.change(screen.getByLabelText("Phone"), {
      target: { value: "123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    expect(
      screen.getByText("Enter a valid phone number."),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/orders")).toBe(
      false,
    );
  });

  it("posts the order as JSON, clears the cart and opens the confirmation", async () => {
    const fetchMock = mockSignedInWithOrders((url, init) =>
      url === "/api/orders" && init?.method === "POST"
        ? jsonResponse(order, 201)
        : undefined,
    );
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/orders/12?placed=1"),
    );

    const post = fetchMock.mock.calls.find(
      ([url, init]) => url === "/api/orders" && init?.method === "POST",
    );
    expect(post).toBeDefined();
    const [, init] = post!;
    expect((init?.headers as Headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(JSON.parse(init?.body as string)).toEqual({
      items: [{ product_id: 3, quantity: 2 }],
      shipping_name: "Asha Rao",
      shipping_phone: "9876543210",
      shipping_address: "12 MG Road, Bengaluru 560001",
    });
    expect(useCartStore.getState().items).toEqual([]);
    expect(routerMock.replace).toHaveBeenCalledTimes(1);
  });

  it("shows an inline error for a delivery address over 500 characters and does not submit", async () => {
    const fetchMock = mockSignedInWithOrders(() => undefined);
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    const address = screen.getByLabelText("Delivery address");
    expect(address).toHaveAttribute("maxlength", "500");
    fillForm();
    fireEvent.change(address, {
      target: { value: "a".repeat(501) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    expect(
      screen.getByText("Address must be 500 characters or fewer."),
    ).toBeInTheDocument();
    expect(address).toHaveAttribute("aria-invalid", "true");
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/orders"),
    ).toBe(false);
  });

  it("shows the server conflict detail and removes a sold-out item from the cart", async () => {
    const fetchMock = mockSignedInWithOrders((url) =>
      url === "/api/orders"
        ? jsonResponse(
            {
              detail: "Only 0 left of Fresh Apples (1kg).",
              product_id: 3,
              available: 0,
            },
            409,
          )
        : undefined,
    );
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Only 0 left of Fresh Apples (1kg).");
    expect(
      within(alert).getByRole("link", { name: "Review your cart" }),
    ).toHaveAttribute("href", "/cart");
    expect(routerMock.replace).not.toHaveBeenCalled();
    expect(useCartStore.getState().items).toEqual([]);
    expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.filter(([url]) => url === "/api/orders"),
    ).toHaveLength(1);
  });

  it("clamps the item to the available stock on a 409 and disables the cart increase", async () => {
    mockSignedInWithOrders((url) =>
      url === "/api/orders"
        ? jsonResponse(
            {
              detail: "Only 1 left of Fresh Apples (1kg).",
              product_id: 3,
              available: 1,
            },
            409,
          )
        : undefined,
    );
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Only 1 left of Fresh Apples (1kg).");
    expect(
      within(alert).getByRole("link", { name: "Review your cart" }),
    ).toHaveAttribute("href", "/cart");
    expect(useCartStore.getState().items).toEqual([
      { ...apple, stock: 1, quantity: 1 },
    ]);

    cleanup();
    renderWithClient(<CartView />);
    expect(
      await screen.findByRole("button", {
        name: "Increase quantity for Fresh Apples (1kg)",
      }),
    ).toBeDisabled();
  });

  it("maps a 400 field error onto the matching inline message", async () => {
    mockSignedInWithOrders((url) =>
      url === "/api/orders"
        ? jsonResponse({ shipping_phone: ["Enter a valid phone number."] }, 400)
        : undefined,
    );
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    expect(
      await screen.findByText("Enter a valid phone number."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the detail when the server rejects an item with a 400", async () => {
    mockSignedInWithOrders((url) =>
      url === "/api/orders"
        ? jsonResponse(
            {
              detail: "One or more products no longer exist.",
              product_ids: [3],
            },
            400,
          )
        : undefined,
    );
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("One or more products no longer exist.");
    expect(
      within(alert).queryByRole("link", { name: "Review your cart" }),
    ).not.toBeInTheDocument();
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("sends the buyer to login when the order request is unauthorized", async () => {
    mockSignedInWithOrders((url, init) => {
      if (url === "/api/orders" && init?.method === "POST") {
        return jsonResponse(
          { detail: "Authentication credentials were not provided." },
          401,
        );
      }
      if (url === "/api/auth/refresh") {
        return jsonResponse({ detail: "Refresh token missing." }, 401);
      }
      return undefined;
    });
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/login"),
    );
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it("sends only one order request when the form is submitted twice", async () => {
    let resolveOrder: (response: Response) => void = () => {};
    const pendingOrder = new Promise<Response>((resolve) => {
      resolveOrder = resolve;
    });
    const fetchMock = mockSignedInWithOrders((url, init) =>
      url === "/api/orders" && init?.method === "POST" ? pendingOrder : undefined,
    );
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fillForm();
    const form = screen
      .getByRole("button", { name: "Place Order" })
      .closest("form") as HTMLFormElement;
    const orderPosts = () =>
      fetchMock.mock.calls.filter(([url]) => url === "/api/orders");
    fireEvent.submit(form);
    fireEvent.submit(form);

    await waitFor(() => expect(orderPosts()).toHaveLength(1));
    expect(
      screen.getByRole("button", { name: "Placing Order…" }),
    ).toBeDisabled();

    resolveOrder(jsonResponse(order, 201));
    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/orders/12?placed=1"),
    );
    expect(orderPosts()).toHaveLength(1);
    expect(useCartStore.getState().items).toEqual([]);
  });

  it("trims the shipping fields and posts only the contract fields", async () => {
    const fetchMock = mockSignedInWithOrders((url, init) =>
      url === "/api/orders" && init?.method === "POST"
        ? jsonResponse(order, 201)
        : undefined,
    );
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "  Asha Rao  " },
    });
    fireEvent.change(screen.getByLabelText("Phone"), {
      target: { value: " 9876543210 " },
    });
    fireEvent.change(screen.getByLabelText("Delivery address"), {
      target: { value: "  12 MG Road, Bengaluru 560001  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/orders/12?placed=1"),
    );
    const post = fetchMock.mock.calls.find(
      ([url, init]) => url === "/api/orders" && init?.method === "POST",
    );
    const body = JSON.parse(post![1]?.body as string) as Record<
      string,
      unknown
    >;
    expect(body).toEqual({
      items: [{ product_id: 3, quantity: 2 }],
      shipping_name: "Asha Rao",
      shipping_phone: "9876543210",
      shipping_address: "12 MG Road, Bengaluru 560001",
    });
  });

  it("shows a generic error, keeps the cart and re-enables the button on a server error", async () => {
    const fetchMock = mockSignedInWithOrders((url) =>
      url === "/api/orders" ? jsonResponse({ detail: "boom" }, 500) : undefined,
    );
    renderWithClient(<CheckoutView />);
    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();

    fillForm();
    fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Could not place your order. Please try again.",
    );
    expect(within(alert).queryByRole("link")).not.toBeInTheDocument();
    expect(routerMock.replace).not.toHaveBeenCalled();
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(
      await screen.findByRole("button", { name: "Place Order" }),
    ).toBeEnabled();
    expect(
      fetchMock.mock.calls.filter(([url]) => url === "/api/orders"),
    ).toHaveLength(1);
  });

  it("shows an error card and retries when delivery settings fail", async () => {
    let attempts = 0;
    mockSignedInWithOrders(
      () => undefined,
      () => {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(settings);
      },
    );
    renderWithClient(<CheckoutView />);

    expect(
      await screen.findByRole("heading", {
        name: "Could not load delivery settings",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Full name")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
  });

  it("uses the server's delivery fee in the order summary", async () => {
    mockSignedInWithOrders(
      () => undefined,
      () =>
        jsonResponse({
          delivery_fee: "25.00",
          free_delivery_above: "1000.00",
        }),
    );
    renderWithClient(<CheckoutView />);

    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();
    const summary = screen.getByRole("complementary", {
      name: "Order Summary",
    });
    expect(within(summary).getByText("₹25")).toBeInTheDocument();
    expect(within(summary).getByText("₹265")).toBeInTheDocument();
  });

  it("shows a card linking to products instead of the form for an empty cart", async () => {
    useCartStore.setState({ items: [] });
    const fetchMock = mockSignedInWithOrders(() => undefined);
    renderWithClient(<CheckoutView />);

    expect(
      await screen.findByRole("heading", { name: "Your cart is empty" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Browse products" }),
    ).toHaveAttribute("href", "/products");
    expect(
      screen.queryByRole("button", { name: "Place Order" }),
    ).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/delivery-settings"),
    ).toBe(false);
  });

  it("charges the fee when no free-delivery threshold is configured", async () => {
    mockSignedInWithOrders(
      () => undefined,
      () => jsonResponse({ delivery_fee: "35.00", free_delivery_above: null }),
    );
    renderWithClient(<CheckoutView />);

    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();
    const summary = screen.getByRole("complementary", {
      name: "Order Summary",
    });
    expect(within(summary).getByText("₹35")).toBeInTheDocument();
    expect(within(summary).getByText("₹275")).toBeInTheDocument();
  });

  it("shows free delivery when the configured fee is zero", async () => {
    mockSignedInWithOrders(
      () => undefined,
      () => jsonResponse({ delivery_fee: "0.00", free_delivery_above: null }),
    );
    renderWithClient(<CheckoutView />);

    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();
    const summary = screen.getByRole("complementary", {
      name: "Order Summary",
    });
    expect(within(summary).getByText("Free")).toBeInTheDocument();
    // Line total, subtotal and total all display ₹240 with a zero fee.
    expect(within(summary).getAllByText("₹240")).toHaveLength(3);
  });

  it("waives delivery at the exact custom threshold", async () => {
    mockSignedInWithOrders(
      () => undefined,
      () =>
        jsonResponse({ delivery_fee: "30.00", free_delivery_above: "240.00" }),
    );
    renderWithClient(<CheckoutView />);

    expect(
      await screen.findByRole("heading", { name: "Checkout" }),
    ).toBeInTheDocument();
    const summary = screen.getByRole("complementary", {
      name: "Order Summary",
    });
    // Subtotal is 2 × ₹120 = ₹240, exactly the threshold.
    expect(within(summary).getByText("Free")).toBeInTheDocument();
    expect(within(summary).getAllByText("₹240")).toHaveLength(3);
  });
});
