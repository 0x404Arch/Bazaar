import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProductCard } from "@/components/product-card";
import { useCartStore } from "@/lib/cart";
import type { Product } from "@/lib/catalog";
import { renderWithClient } from "@/test-utils";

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
  it("keeps the image and title links to the product detail page", () => {
    renderWithClient(<ProductCard product={product} actionLabel="Add" />);

    const links = screen.getAllByRole("link", { name: "Ceramic Mug" });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "/products/7");
    }
    expect(screen.getByRole("img", { name: "Ceramic Mug" })).toHaveAttribute(
      "src",
      expect.stringContaining("mug.jpg"),
    );
  });

  it("adds the product snapshot to the cart from the Add button", () => {
    renderWithClient(<ProductCard product={product} actionLabel="Add" />);

    const button = screen.getByRole("button", { name: "Add to Cart" });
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
  });

  it("clamps repeated adds to the available stock", () => {
    renderWithClient(
      <ProductCard product={{ ...product, stock: 2 }} actionLabel="Add" />,
    );

    const button = screen.getByRole("button", { name: "Add to Cart" });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);

    expect(useCartStore.getState().items[0].quantity).toBe(2);
  });

  it("disables the add button with Out of stock text when sold out", () => {
    renderWithClient(
      <ProductCard product={{ ...product, stock: 0 }} actionLabel="Add" />,
    );

    const button = screen.getByRole("button", { name: "Out of stock" });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Out of stock");
    expect(useCartStore.getState().items).toEqual([]);
  });
});
