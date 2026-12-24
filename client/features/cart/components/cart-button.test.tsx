import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CartButton } from "./cart-button";
import { CART_STORAGE_KEY, useCartStore } from "@/features/cart/store";
import type { CartItem } from "@/features/cart/types";
import { renderWithClient } from "@/test/utils";

const apple: CartItem = {
  productId: 3,
  name: "Fresh Apples (1kg)",
  price: "120.00",
  imageUrl: "/media/products/apples.png",
  sellerUsername: "FreshMart",
  stock: 500,
  quantity: 1,
};

const banana: CartItem = {
  productId: 4,
  name: "Bananas (1kg)",
  price: "60.00",
  imageUrl: null,
  sellerUsername: "GreenGrocer",
  stock: 500,
  quantity: 1,
};

beforeEach(() => {
  useCartStore.setState({ items: [] });
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
});

afterEach(() => {
  useCartStore.setState({ items: [] });
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
});

describe("CartButton", () => {
  it("links to the cart with no badge when empty", () => {
    renderWithClient(<CartButton />);

    const link = screen.getByRole("link", { name: "Cart" });
    expect(link).toHaveAttribute("href", "/cart");
    expect(link.textContent).toBe("");
  });

  it("uses the singular label and count for one item", () => {
    useCartStore.setState({ items: [apple] });
    renderWithClient(<CartButton />);

    expect(
      screen.getByRole("link", { name: "Cart, 1 item" }),
    ).toHaveTextContent("1");
  });

  it("caps the badge at 99+ while the label keeps the real count", () => {
    const items: CartItem[] = Array.from({ length: 100 }, (_, index) => ({
      ...apple,
      productId: index + 1,
      name: `Product ${index + 1}`,
      quantity: 2,
    }));
    useCartStore.setState({ items });
    renderWithClient(<CartButton />);

    const link = screen.getByRole("link", { name: "Cart, 100 items" });
    expect(link).toHaveTextContent("99+");
  });

  it("shows the persisted distinct item count after rehydrating from localStorage", async () => {
    window.localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        state: {
          items: [
            { ...apple, quantity: 3 },
            { ...banana, quantity: 1 },
          ],
        },
        version: 0,
      }),
    );

    await useCartStore.persist.rehydrate();
    renderWithClient(<CartButton />);

    expect(
      screen.getByRole("link", { name: "Cart, 2 items" }),
    ).toHaveTextContent("2");
  });
});
