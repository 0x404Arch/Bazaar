import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartView } from "@/components/cart-view";
import { useCartStore, type CartItem } from "@/lib/cart";
import { renderWithClient } from "@/test-utils";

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

function setCart(items: CartItem[]) {
  useCartStore.setState({ items });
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
  it("renders items with sellers, totals and the trust strip", () => {
    setCart([apple, banana]);
    renderWithClient(<CartView />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /Your Cart\s*\(3 items\)/,
    );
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

    const summary = screen.getByRole("complementary", {
      name: "Order Summary",
    });
    expect(within(summary).getByText("Subtotal")).toBeInTheDocument();
    expect(within(summary).getByText("₹300")).toBeInTheDocument();
    expect(within(summary).getByText("₹40")).toBeInTheDocument();
    expect(within(summary).getByText("₹340")).toBeInTheDocument();
    expect(
      within(summary).getByRole("link", { name: /Proceed to Checkout/ }),
    ).toHaveAttribute("href", "/checkout");
    expect(
      within(summary).getByText("Secure Checkout · Cash on Delivery"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("Free delivery on orders above ₹500"),
    ).toBeInTheDocument();
    expect(screen.getByText("Support Local Businesses")).toBeInTheDocument();
    expect(
      screen.queryByText("Delivery is free on orders above ₹500."),
    ).not.toBeInTheDocument();
  });

  it("updates the line total, subtotal and total from the stepper", () => {
    setCart([{ ...apple, quantity: 1, stock: 3 }]);
    renderWithClient(<CartView />);

    const items = screen.getByRole("region", { name: "Cart items" });
    const summary = screen.getByRole("complementary", {
      name: "Order Summary",
    });
    expect(within(summary).getByText("₹160")).toBeInTheDocument();

    const decrease = within(items).getByRole("button", {
      name: "Decrease quantity for Fresh Apples (1kg)",
    });
    const increase = within(items).getByRole("button", {
      name: "Increase quantity for Fresh Apples (1kg)",
    });
    expect(decrease).toBeDisabled();

    fireEvent.click(increase);
    expect(within(items).getByText("2")).toBeInTheDocument();
    expect(within(items).getByText("₹240")).toBeInTheDocument();
    expect(within(summary).getByText("₹280")).toBeInTheDocument();
    expect(decrease).toBeEnabled();

    fireEvent.click(increase);
    expect(increase).toBeDisabled();
    expect(within(items).getByText("₹360")).toBeInTheDocument();
    expect(within(summary).getByText("₹400")).toBeInTheDocument();

    fireEvent.click(decrease);
    expect(within(items).getByText("₹240")).toBeInTheDocument();
  });

  it("removes an item and shows the empty state once the cart is empty", () => {
    setCart([apple]);
    renderWithClient(<CartView />);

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

  it("shows the empty state for an empty cart", () => {
    renderWithClient(<CartView />);

    expect(
      screen.getByRole("heading", { name: "Your cart is empty" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Order Summary" }),
    ).not.toBeInTheDocument();
  });

  it("shows free delivery above ₹500 and the threshold hint", () => {
    setCart([{ ...apple, price: "250.00", quantity: 2 }]);
    renderWithClient(<CartView />);

    const summary = screen.getByRole("complementary", {
      name: "Order Summary",
    });
    expect(within(summary).getByText("Free")).toBeInTheDocument();
    expect(within(summary).queryByText("₹40")).not.toBeInTheDocument();
    expect(within(summary).getAllByText("₹500")).toHaveLength(2);
    expect(
      within(summary).getByText("Delivery is free on orders above ₹500."),
    ).toBeInTheDocument();
  });
});
