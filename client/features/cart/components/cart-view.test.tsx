import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartView } from "./cart-view";
import { useCartStore } from "@/features/cart/store";
import type { CartItem } from "@/features/cart/types";
import type { DeliverySettings } from "@/features/orders/types";
import { jsonResponse, mockFetch, renderWithClient } from "@/test/utils";

const apple: CartItem = {
  productId: 3,
  name: "Fresh Apples (1kg)",
  price: "120.00",
  imageUrl: "/media/products/apples.png",
  sellerUsername: "FreshMart",
  stock: 5,
  quantity: 2,
};

const banana: CartItem = {
  productId: 4,
  name: "Bananas (1kg)",
  price: "60.00",
  imageUrl: null,
  sellerUsername: "GreenGrocer",
  stock: 4,
  quantity: 1,
};

const settings: DeliverySettings = {
  delivery_fee: "40.00",
  free_delivery_above: "500.00",
};

function setCart(items: CartItem[]) {
  useCartStore.setState({ items });
}

/** Serves the public delivery settings endpoint; any other URL is unexpected. */
function mockDeliverySettings(value: DeliverySettings = settings) {
  return mockFetch((url) =>
    url === "/api/delivery-settings" ? jsonResponse(value) : undefined,
  );
}

async function summary() {
  return screen.findByRole("complementary", { name: "Order Summary" });
}

beforeEach(() => {
  setCart([]);
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
});

afterEach(() => {
  setCart([]);
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
  vi.unstubAllGlobals();
});

describe("CartView", () => {
  it("renders items with sellers, totals and the trust strip", async () => {
    setCart([apple, banana]);
    mockDeliverySettings();
    renderWithClient(<CartView />);

    expect(
      await screen.findByRole("heading", { level: 1, name: /Your Cart/ }),
    ).toHaveTextContent(/Your Cart\s*\(2 items\)/);
    expect(
      screen.getByRole("link", { name: /Continue Shopping/ }),
    ).toHaveAttribute("href", "/products");

    const items = screen.getByRole("region", { name: "Cart items" });
    expect(within(items).getByText("Fresh Apples (1kg)")).toBeInTheDocument();
    expect(within(items).getByText("by FreshMart")).toBeInTheDocument();
    expect(within(items).getByText("Bananas (1kg)")).toBeInTheDocument();
    expect(within(items).getByText("by GreenGrocer")).toBeInTheDocument();
    expect(within(items).getByText("₹240")).toBeInTheDocument();
    expect(within(items).getAllByText("₹120")).toHaveLength(1);
    expect(within(items).getAllByText("₹60")).toHaveLength(2);
    expect(
      within(items).getByRole("link", { name: "Fresh Apples (1kg)" }),
    ).toHaveAttribute("href", "/products/3");

    const orderSummary = await summary();
    expect(within(orderSummary).getByText("Subtotal")).toBeInTheDocument();
    expect(within(orderSummary).getByText("₹300")).toBeInTheDocument();
    expect(within(orderSummary).getByText("₹40")).toBeInTheDocument();
    expect(within(orderSummary).getByText("₹340")).toBeInTheDocument();
    expect(
      within(orderSummary).getByRole("link", { name: /Proceed to Checkout/ }),
    ).toHaveAttribute("href", "/checkout");
    expect(
      within(orderSummary).getByText("Secure Checkout · Cash on Delivery"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("Free delivery on orders at or above ₹500"),
    ).toBeInTheDocument();
    expect(screen.getByText("Support Local Businesses")).toBeInTheDocument();
    expect(
      screen.queryByText("Delivery is free on orders at or above ₹500."),
    ).not.toBeInTheDocument();
  });

  it("updates the line total, subtotal and total from the stepper", async () => {
    setCart([{ ...apple, quantity: 1, stock: 3 }]);
    mockDeliverySettings();
    renderWithClient(<CartView />);

    const orderSummary = await summary();
    const items = screen.getByRole("region", { name: "Cart items" });
    expect(within(orderSummary).getByText("₹160")).toBeInTheDocument();

    const decrease = within(items).getByRole("button", {
      name: "Decrease quantity for Fresh Apples (1kg)",
    });
    const increase = within(items).getByRole("button", {
      name: "Increase quantity for Fresh Apples (1kg)",
    });
    expect(decrease).toBeEnabled();

    fireEvent.click(increase);
    expect(within(items).getByText("2")).toBeInTheDocument();
    expect(within(items).getByText("₹240")).toBeInTheDocument();
    expect(within(orderSummary).getByText("₹280")).toBeInTheDocument();
    expect(decrease).toBeEnabled();

    fireEvent.click(increase);
    expect(increase).toBeDisabled();
    expect(within(items).getByText("₹360")).toBeInTheDocument();
    expect(within(orderSummary).getByText("₹400")).toBeInTheDocument();

    fireEvent.click(decrease);
    expect(within(items).getByText("₹240")).toBeInTheDocument();

    fireEvent.click(decrease);
    expect(within(items).getByText("1")).toBeInTheDocument();

    fireEvent.click(decrease);
    expect(useCartStore.getState().items).toEqual([]);
    expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeInTheDocument();
  });

  it("removes an item and shows the empty state once the cart is empty", async () => {
    setCart([apple]);
    mockDeliverySettings();
    renderWithClient(<CartView />);

    await summary();
    fireEvent.click(
      screen.getByRole("button", { name: "Remove Fresh Apples (1kg)" }),
    );

    expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse products" })).toHaveAttribute(
      "href",
      "/products",
    );
    expect(useCartStore.getState().items).toEqual([]);
  });

  it("shows the empty state without fetching delivery settings", () => {
    const fetchMock = mockDeliverySettings();
    renderWithClient(<CartView />);

    expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Order Summary" }),
    ).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows free delivery at or above the configured threshold and the hint", async () => {
    setCart([{ ...apple, price: "250.00", quantity: 2 }]);
    mockDeliverySettings();
    renderWithClient(<CartView />);

    const orderSummary = await summary();
    expect(within(orderSummary).getByText("Free")).toBeInTheDocument();
    expect(within(orderSummary).queryByText("₹40")).not.toBeInTheDocument();
    expect(within(orderSummary).getAllByText("₹500")).toHaveLength(2);
    expect(
      within(orderSummary).getByText("Delivery is free on orders at or above ₹500."),
    ).toBeInTheDocument();
  });

  it("uses a custom fee and threshold from the server", async () => {
    setCart([apple, banana]);
    mockDeliverySettings({
      delivery_fee: "25.00",
      free_delivery_above: "1000.00",
    });
    renderWithClient(<CartView />);

    const orderSummary = await summary();
    expect(within(orderSummary).getByText("₹25")).toBeInTheDocument();
    expect(within(orderSummary).getByText("₹325")).toBeInTheDocument();
    expect(
      screen.getByText("Free delivery on orders at or above ₹1,000"),
    ).toBeInTheDocument();
  });

  it("waives delivery at the exact custom threshold from float-prone prices", async () => {
    // 19.99 × 5 = 99.95 in the server's decimals; JavaScript yields
    // 99.94999999999999, which must still count as reaching the threshold.
    setCart([{ ...apple, price: "19.99", quantity: 5 }]);
    mockDeliverySettings({
      delivery_fee: "40.00",
      free_delivery_above: "99.95",
    });
    renderWithClient(<CartView />);

    const orderSummary = await summary();
    expect(within(orderSummary).getByText("Free")).toBeInTheDocument();
    expect(within(orderSummary).queryByText("₹40")).not.toBeInTheDocument();
  });

  it("hides the free-delivery promise when no threshold is configured", async () => {
    setCart([apple, banana]);
    mockDeliverySettings({ delivery_fee: "40.00", free_delivery_above: null });
    renderWithClient(<CartView />);

    const orderSummary = await summary();
    expect(within(orderSummary).getByText("₹40")).toBeInTheDocument();
    expect(within(orderSummary).getByText("₹340")).toBeInTheDocument();
    expect(screen.queryByText(/Free delivery/)).not.toBeInTheDocument();
    expect(screen.getByText("Support Local Businesses")).toBeInTheDocument();
  });

  it("promises free delivery on every order when the fee is zero", async () => {
    setCart([apple, banana]);
    mockDeliverySettings({ delivery_fee: "0.00", free_delivery_above: null });
    renderWithClient(<CartView />);

    const orderSummary = await summary();
    expect(within(orderSummary).getByText("Free")).toBeInTheDocument();
    expect(within(orderSummary).getAllByText("₹300")).toHaveLength(2);
    expect(
      screen.getByText("Free delivery on every order"),
    ).toBeInTheDocument();
  });

  it("shows an error card and retries the delivery settings request", async () => {
    setCart([apple, banana]);
    let attempts = 0;
    const fetchMock = mockFetch((url) => {
      if (url !== "/api/delivery-settings") return undefined;
      attempts += 1;
      return attempts === 1
        ? jsonResponse({ detail: "boom" }, 500)
        : jsonResponse(settings);
    });
    renderWithClient(<CartView />);

    expect(
      await screen.findByRole("heading", {
        name: "Could not load delivery settings",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Order Summary" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    const orderSummary = await summary();
    expect(within(orderSummary).getByText("₹340")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.filter(([url]) => url === "/api/delivery-settings"),
    ).toHaveLength(2);
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", {
          name: "Could not load delivery settings",
        }),
      ).not.toBeInTheDocument(),
    );
  });
});
