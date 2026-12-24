import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProductCard } from "./product-card";
import { useCartStore } from "@/features/cart/store";
import type { Product } from "@/features/products/types";
import { renderWithClient } from "@/test/utils";

const product: Product = {
  id: 7,
  name: "Ceramic Mug",
  description: "Hand painted mug",
  price: "299.00",
  stock: 12,
  is_low_stock: false,
  category: 4,
  category_name: "Home & Living",
  category_slug: "home-living",
  seller: 2,
  seller_username: "HomeEssentials",
  image_url: "/media/products/mug.jpg",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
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

describe("ProductCard", () => {
  it("does not render a wishlist heart", () => {
    const { container } = renderWithClient(
      <ProductCard product={product} actionLabel="Add" />,
    );

    expect(container.querySelector(".lucide-heart")).not.toBeInTheDocument();
  });

  it("keeps a single focusable link to the product detail page", () => {
    const { container } = renderWithClient(
      <ProductCard product={product} actionLabel="Add" />,
    );

    const link = screen.getByRole("link", { name: "Ceramic Mug" });
    expect(link).toHaveAttribute("href", "/products/7");

    const imageLink = container.querySelector(
      'a[href="/products/7"][aria-hidden="true"]',
    );
    expect(imageLink).toHaveAttribute("tabindex", "-1");
    expect(
      screen.getByRole("img", { name: "Ceramic Mug", hidden: true }),
    ).toHaveAttribute("src", expect.stringContaining("mug.jpg"));
  });

  it("adds the product snapshot to the cart from the Add button", () => {
    renderWithClient(<ProductCard product={product} actionLabel="Add" />);

    const button = screen.getByRole("button", {
      name: "Add Ceramic Mug to cart",
    });
    expect(button).toHaveTextContent("Add");

    fireEvent.click(button);

    expect(useCartStore.getState().items).toEqual([
      {
        productId: 7,
        name: "Ceramic Mug",
        price: "299.00",
        imageUrl: "/media/products/mug.jpg",
        sellerUsername: "HomeEssentials",
        stock: 12,
        quantity: 1,
      },
    ]);
    expect(
      screen.getByRole("button", {
        name: "Decrease quantity for Ceramic Mug",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Increase quantity for Ceramic Mug",
      }),
    ).toBeInTheDocument();
  });

  it("increments and removes the item with the quantity controls", () => {
    renderWithClient(<ProductCard product={product} actionLabel="Add" />);

    fireEvent.click(
      screen.getByRole("button", { name: "Add Ceramic Mug to cart" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Increase quantity for Ceramic Mug" }),
    );
    expect(useCartStore.getState().items[0].quantity).toBe(2);

    fireEvent.click(
      screen.getByRole("button", { name: "Decrease quantity for Ceramic Mug" }),
    );
    expect(useCartStore.getState().items[0].quantity).toBe(1);

    fireEvent.click(
      screen.getByRole("button", { name: "Decrease quantity for Ceramic Mug" }),
    );
    expect(useCartStore.getState().items).toEqual([]);
    expect(
      screen.getByRole("button", { name: "Add Ceramic Mug to cart" }),
    ).toBeInTheDocument();
  });

  it("clamps quantity increments to the available stock", () => {
    renderWithClient(
      <ProductCard product={{ ...product, stock: 2 }} actionLabel="Add" />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Add Ceramic Mug to cart" }),
    );
    const increase = screen.getByRole("button", {
      name: "Increase quantity for Ceramic Mug",
    });
    fireEvent.click(increase);
    fireEvent.click(increase);

    expect(useCartStore.getState().items[0].quantity).toBe(2);
    expect(increase).toBeDisabled();
  });

  it("disables the add button with Out of stock text when sold out", () => {
    renderWithClient(
      <ProductCard product={{ ...product, stock: 0 }} actionLabel="Add" />,
    );

    const button = screen.getByRole("button", {
      name: "Ceramic Mug is out of stock",
    });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Out of stock");
    expect(useCartStore.getState().items).toEqual([]);
  });
});
