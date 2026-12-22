"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Snapshot of a product kept in the browser cart. The server reprices at checkout. */
export type CartItem = {
  productId: number;
  name: string;
  price: string;
  imageUrl: string | null;
  sellerUsername: string;
  stock: number;
  quantity: number;
};

type CartState = {
  items: CartItem[];
  addItem: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  removeItem: (productId: number) => void;
  setQuantity: (productId: number, quantity: number) => void;
  setStock: (productId: number, stock: number) => void;
  clear: () => void;
};

export const CART_STORAGE_KEY = "bazaar-cart";

function clampQuantity(quantity: number, stock: number): number {
  const wanted = Number.isFinite(quantity) ? Math.floor(quantity) : 1;
  return Math.max(1, Math.min(wanted, Math.max(1, stock)));
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      addItem: (item, quantity = 1) =>
        set((state) => {
          if (item.stock < 1) {
            return state;
          }
          const existing = state.items.find(
            (current) => current.productId === item.productId,
          );
          if (existing) {
            return {
              items: state.items.map((current) =>
                current.productId === item.productId
                  ? {
                      ...item,
                      quantity: clampQuantity(
                        current.quantity + quantity,
                        item.stock,
                      ),
                    }
                  : current,
              ),
            };
          }
          return {
            items: [
              ...state.items,
              { ...item, quantity: clampQuantity(quantity, item.stock) },
            ],
          };
        }),
      removeItem: (productId) =>
        set((state) => ({
          items: state.items.filter((item) => item.productId !== productId),
        })),
      setQuantity: (productId, quantity) =>
        set((state) => {
          const nextQuantity = Number.isFinite(quantity)
            ? Math.floor(quantity)
            : 1;
          if (nextQuantity <= 0) {
            return {
              items: state.items.filter((item) => item.productId !== productId),
            };
          }
          return {
            items: state.items.map((item) =>
              item.productId === productId
                ? {
                    ...item,
                    quantity: clampQuantity(nextQuantity, item.stock),
                  }
                : item,
            ),
          };
        }),
      setStock: (productId, stock) =>
        set((state) => ({
          items: state.items.map((item) => {
            if (item.productId !== productId) return item;
            const nextStock = Math.max(1, Math.floor(stock));
            return {
              ...item,
              stock: nextStock,
              quantity: clampQuantity(item.quantity, nextStock),
            };
          }),
        })),
      clear: () => set({ items: [] }),
    }),
    {
      name: CART_STORAGE_KEY,
      partialize: (state) => ({ items: state.items }),
    },
  ),
);

export function useCartItems(): CartItem[] {
  return useCartStore((state) => state.items);
}

/** Total number of units in the cart. */
export function useCartCount(): number {
  return useCartStore((state) =>
    state.items.reduce((count, item) => count + item.quantity, 0),
  );
}

/** Estimated subtotal from the stored snapshots; the server recomputes it. */
export function useCartSubtotal(): number {
  return useCartStore((state) =>
    state.items.reduce(
      (total, item) => total + Number(item.price) * item.quantity,
      0,
    ),
  );
}
