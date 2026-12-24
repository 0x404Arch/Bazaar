import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CART_STORAGE_KEY,
  useCartCount,
  useCartItems,
  useCartStore,
  useCartSubtotal,
} from "./store";

const apple = {
  productId: 3,
  name: "Fresh Apples (1kg)",
  price: "120.00",
  imageUrl: "/media/products/apples.png",
  sellerUsername: "FreshMart",
  stock: 3,
};

const banana = {
  productId: 4,
  name: "Bananas (1kg)",
  price: "60.50",
  imageUrl: null,
  sellerUsername: "GreenGrocer",
  stock: 5,
};

beforeEach(() => {
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
  useCartStore.setState({ items: [] });
});

afterEach(() => {
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
  useCartStore.setState({ items: [] });
});

describe("cart store", () => {
  it("adds a new item with quantity 1 and its snapshot", () => {
    useCartStore.getState().addItem(apple);

    expect(useCartStore.getState().items).toEqual([{ ...apple, quantity: 1 }]);
  });

  it("increases an existing item and clamps to stock", () => {
    useCartStore.getState().addItem(apple, 2);
    useCartStore.getState().addItem(apple, 2);

    expect(useCartStore.getState().items).toEqual([{ ...apple, quantity: 3 }]);
  });

  it("ignores an out-of-stock product", () => {
    useCartStore.getState().addItem({ ...apple, stock: 0 });

    expect(useCartStore.getState().items).toEqual([]);
  });

  it("clamps add quantity to at least 1", () => {
    useCartStore.getState().addItem(apple, 0);

    expect(useCartStore.getState().items[0].quantity).toBe(1);
  });

  it("clamps positive setQuantity values to stock", () => {
    useCartStore.getState().addItem(apple);

    useCartStore.getState().setQuantity(apple.productId, 99);
    expect(useCartStore.getState().items[0].quantity).toBe(3);

    useCartStore.getState().setQuantity(999, 2);
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it("removes an item when its quantity is decreased to zero", () => {
    useCartStore.getState().addItem(apple);

    useCartStore.getState().setQuantity(apple.productId, 0);

    expect(useCartStore.getState().items).toEqual([]);
  });

  it("updates the stock snapshot and clamps the quantity to it", () => {
    useCartStore.getState().addItem(apple, 2);

    useCartStore.getState().setStock(apple.productId, 1);

    expect(useCartStore.getState().items).toEqual([
      { ...apple, stock: 1, quantity: 1 },
    ]);
  });

  it("removes an item and clears the cart", () => {
    useCartStore.getState().addItem(apple);
    useCartStore.getState().addItem(banana);
    useCartStore.getState().removeItem(apple.productId);

    expect(useCartStore.getState().items.map((item) => item.productId)).toEqual(
      [banana.productId],
    );

    useCartStore.getState().clear();
    expect(useCartStore.getState().items).toEqual([]);
  });

  it("shows one line per distinct product when adding 2 of one and 1 of another", () => {
    useCartStore.getState().addItem(apple, 2);
    useCartStore.getState().addItem(banana, 1);

    expect(
      useCartStore.getState().items.map(({ productId, quantity }) => ({
        productId,
        quantity,
      })),
    ).toEqual([
      { productId: apple.productId, quantity: 2 },
      { productId: banana.productId, quantity: 1 },
    ]);

    const { result } = renderHook(() => ({
      count: useCartCount(),
      subtotal: useCartSubtotal(),
    }));
    expect(result.current.count).toBe(2);
    expect(result.current.subtotal).toBe(2 * 120 + 60.5);
  });

  it("counts distinct line items and derives subtotal from quantities and prices", () => {
    useCartStore.getState().addItem(apple, 2);
    useCartStore.getState().addItem(banana, 3);

    const { result } = renderHook(() => ({
      items: useCartItems(),
      count: useCartCount(),
      subtotal: useCartSubtotal(),
    }));

    expect(result.current.items).toHaveLength(2);
    expect(result.current.count).toBe(2);
    expect(result.current.subtotal).toBe(2 * 120 + 3 * 60.5);
  });

  it("persists items under the bazaar-cart localStorage key", () => {
    act(() => {
      useCartStore.getState().addItem(apple, 2);
    });

    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const stored = JSON.parse(raw ?? "") as {
      state: { items: { productId: number; quantity: number }[] };
    };
    expect(stored.state.items).toEqual([
      expect.objectContaining({ productId: apple.productId, quantity: 2 }),
    ]);
  });

  it("rehydrates the saved cart from localStorage after a reload", async () => {
    window.localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        state: {
          items: [
            { ...apple, quantity: 2 },
            { ...banana, quantity: 1 },
          ],
        },
        version: 0,
      }),
    );

    await useCartStore.persist.rehydrate();

    expect(useCartStore.getState().items).toEqual([
      { ...apple, quantity: 2 },
      { ...banana, quantity: 1 },
    ]);
    const { result } = renderHook(() => ({
      count: useCartCount(),
      subtotal: useCartSubtotal(),
    }));
    expect(result.current.count).toBe(2);
    expect(result.current.subtotal).toBe(2 * 120 + 60.5);
  });

  it("clamps an existing quantity to a lower stock when the product is re-added", () => {
    useCartStore.getState().addItem(apple, 4);

    useCartStore.getState().addItem({ ...apple, stock: 2 });

    expect(useCartStore.getState().items).toEqual([
      { ...apple, stock: 2, quantity: 2 },
    ]);
  });

  it("ignores a non-finite quantity and falls back to 1", () => {
    useCartStore.getState().addItem(apple, Number.NaN);

    expect(useCartStore.getState().items[0].quantity).toBe(1);
  });
});
