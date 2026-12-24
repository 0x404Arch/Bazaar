import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProductDetail } from "./product-detail";
import { useCartStore } from "@/features/cart/store";
import type { Product } from "@/features/products/types";
import { jsonResponse, mockFetch, renderWithClient } from "@/test/utils";

const { paramsMock, routerMock } = vi.hoisted(() => ({
  paramsMock: { id: "7" },
  routerMock: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useParams: () => paramsMock,
  usePathname: () => "/products/7",
  useRouter: () => routerMock,
}));

const product: Product = {
  id: 7,
  name: "Ceramic Mug",
  description: "Hand painted mug\nMade in Jaipur",
  price: "299.00",
  stock: 3,
  is_low_stock: true,
  category: 4,
  category_name: "Home & Living",
  category_slug: "home-living",
  seller: 2,
  seller_username: "HomeEssentials",
  image_url: "/media/products/mug.jpg",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

afterEach(() => {
  vi.unstubAllGlobals();
  paramsMock.id = "7";
  routerMock.push.mockClear();
  useCartStore.setState({ items: [] });
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
});

describe("ProductDetail", () => {
  it("renders the product, breadcrumb, trust row and seller card", async () => {
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    renderWithClient(<ProductDetail />);

    const breadcrumb = await screen.findByRole("navigation", {
      name: "Breadcrumb",
    });
    expect(
      within(breadcrumb).getByRole("link", { name: "Home" }),
    ).toHaveAttribute("href", "/");
    expect(
      within(breadcrumb).getByRole("link", { name: "Home & Living" }),
    ).toHaveAttribute("href", "/products?category=home-living");
    expect(
      within(breadcrumb).getByText("Ceramic Mug"),
    ).toHaveAttribute("aria-current", "page");

    expect(
      screen.getByRole("heading", { name: "Ceramic Mug" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No reviews yet")).toBeInTheDocument();
    expect(screen.getByText("₹299")).toBeInTheDocument();
    expect(screen.getByText("Only 3 left")).toBeInTheDocument();
    expect(screen.getByText("Sold by: HomeEssentials")).toBeInTheDocument();

    expect(
      screen.getAllByText(/Hand painted mug\s+Made in Jaipur/),
    ).toHaveLength(2);

    const image = screen.getByRole("img", { name: "Ceramic Mug" });
    expect(image).toHaveAttribute("src", expect.stringContaining("mug.jpg"));
    const zoom = screen.getByRole("link", {
      name: "View larger image of Ceramic Mug",
    });
    expect(zoom).toHaveAttribute("href", "/media/products/mug.jpg");
    expect(zoom).toHaveAttribute("target", "_blank");

    expect(screen.getByText("Fresh Quality")).toBeInTheDocument();
    expect(screen.getByText("Local Seller")).toBeInTheDocument();
    expect(screen.getByText("Fast Delivery")).toBeInTheDocument();

    const sellerCard = screen.getByRole("region", {
      name: "About the Seller",
    });
    expect(within(sellerCard).getByText("HomeEssentials")).toBeInTheDocument();
    expect(within(sellerCard).getByText("Seller on Bazaar")).toBeInTheDocument();
    expect(
      within(sellerCard).getByRole("link", { name: "Visit Store" }),
    ).toHaveAttribute("href", "/products?seller=HomeEssentials");

    expect(
      screen.getByRole("heading", { name: /Support Local Shop Local/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", {
        name: "Illustration of a local market stall",
      }),
    ).toHaveAttribute("src", expect.stringContaining("support-local.jpg"));
  });

  it("switches between the honest product tabs", async () => {
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    renderWithClient(<ProductDetail />);

    const descriptionTab = await screen.findByRole("tab", {
      name: "Description",
    });
    const specsTab = screen.getByRole("tab", { name: "Specifications" });
    const reviewsTab = screen.getByRole("tab", { name: "Reviews" });

    expect(descriptionTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      "tab-description",
    );

    fireEvent.click(specsTab);
    expect(specsTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      "tab-specifications",
    );
    expect(screen.getByText("No specifications provided.")).toBeInTheDocument();

    fireEvent.click(reviewsTab);
    expect(reviewsTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("No reviews yet.")).toBeInTheDocument();

    fireEvent.keyDown(reviewsTab, { key: "ArrowLeft" });
    expect(specsTab).toHaveAttribute("aria-selected", "true");

    fireEvent.click(descriptionTab);
    expect(
      screen.getByRole("tabpanel"),
    ).toHaveTextContent("Hand painted mug");
  });

  it("shows only the Add button until an item is added, then swaps in the cart-backed stepper", async () => {
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    renderWithClient(<ProductDetail />);

    const addButton = await screen.findByRole("button", {
      name: "Add Ceramic Mug to cart",
    });
    expect(readQuantity()).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: "Decrease quantity for Ceramic Mug",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Increase quantity for Ceramic Mug",
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    fireEvent.click(addButton);

    expect(
      screen.queryByRole("button", { name: "Add Ceramic Mug to cart" }),
    ).not.toBeInTheDocument();
    expect(readQuantity()).toBe("1");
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
    expect(screen.getByRole("status")).toHaveTextContent(
      "Added Ceramic Mug to your cart.",
    );
    expect(useCartStore.getState().items).toEqual([
      {
        productId: 7,
        name: "Ceramic Mug",
        price: "299.00",
        imageUrl: "/media/products/mug.jpg",
        sellerUsername: "HomeEssentials",
        stock: 3,
        quantity: 1,
      },
    ]);
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("updates the cart quantity directly with the stepper, bounds it by stock and removes the item at zero", async () => {
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    renderWithClient(<ProductDetail />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Add Ceramic Mug to cart" }),
    );

    const increase = screen.getByRole("button", {
      name: "Increase quantity for Ceramic Mug",
    });
    const decrease = screen.getByRole("button", {
      name: "Decrease quantity for Ceramic Mug",
    });

    fireEvent.click(increase);
    expect(readQuantity()).toBe("2");
    expect(useCartStore.getState().items[0].quantity).toBe(2);

    fireEvent.click(increase);
    expect(readQuantity()).toBe("3");
    expect(increase).toBeDisabled();

    fireEvent.click(increase);
    expect(readQuantity()).toBe("3");
    expect(useCartStore.getState().items[0].quantity).toBe(3);

    fireEvent.click(decrease);
    expect(readQuantity()).toBe("2");
    expect(useCartStore.getState().items[0].quantity).toBe(2);

    fireEvent.click(decrease);
    expect(readQuantity()).toBe("1");

    fireEvent.click(decrease);
    expect(useCartStore.getState().items).toEqual([]);
    expect(readQuantity()).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: "Decrease quantity for Ceramic Mug",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Increase quantity for Ceramic Mug",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add Ceramic Mug to cart" }),
    ).toBeInTheDocument();
  });

  it("reads the current quantity from the cart store", async () => {
    useCartStore.setState({
      items: [
        {
          productId: 7,
          name: "Ceramic Mug",
          price: "299.00",
          imageUrl: "/media/products/mug.jpg",
          sellerUsername: "HomeEssentials",
          stock: 3,
          quantity: 2,
        },
      ],
    });
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    renderWithClient(<ProductDetail />);

    expect(
      await screen.findByRole("button", {
        name: "Increase quantity for Ceramic Mug",
      }),
    ).toBeInTheDocument();
    expect(readQuantity()).toBe("2");
    expect(
      screen.queryByRole("button", { name: "Add Ceramic Mug to cart" }),
    ).not.toBeInTheDocument();
  });

  it("adds one item and routes to the cart when Buy Now is clicked with an empty cart", async () => {
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    renderWithClient(<ProductDetail />);

    fireEvent.click(await screen.findByRole("button", { name: "Buy Now" }));

    expect(routerMock.push).toHaveBeenCalledWith("/cart");
    expect(useCartStore.getState().items).toEqual([
      expect.objectContaining({ productId: 7, quantity: 1 }),
    ]);
  });

  it("routes to the cart without changing the cart when Buy Now is clicked with the item already in the cart", async () => {
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    renderWithClient(<ProductDetail />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Add Ceramic Mug to cart" }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Increase quantity for Ceramic Mug",
      }),
    );
    expect(readQuantity()).toBe("2");

    fireEvent.click(screen.getByRole("button", { name: "Buy Now" }));

    expect(routerMock.push).toHaveBeenCalledWith("/cart");
    expect(routerMock.push).toHaveBeenCalledTimes(1);
    expect(useCartStore.getState().items).toEqual([
      expect.objectContaining({ productId: 7, quantity: 2 }),
    ]);
  });

  it("shows not found for a missing product", async () => {
    mockFetch((url) =>
      url === "/api/products/7"
        ? jsonResponse({ detail: "Not found." }, 404)
        : undefined,
    );
    renderWithClient(<ProductDetail />);

    expect(
      await screen.findByRole("heading", { name: "Product not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to products" })).toHaveAttribute(
      "href",
      "/products",
    );
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("offers a retry when loading the product fails", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/products/7") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(product);
      }
      return undefined;
    });
    renderWithClient(<ProductDetail />);

    expect(
      await screen.findByRole("heading", { name: "Could not load this product" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { name: "Ceramic Mug" }),
    ).toBeInTheDocument();
  });

  it("resets the product view when navigating to another product while keeping the cart", async () => {
    const other: Product = {
      ...product,
      id: 8,
      name: "Second Mug",
      stock: 10,
    };
    mockFetch((url) => {
      if (url === "/api/products/7") {
        return jsonResponse(product);
      }
      if (url === "/api/products/8") {
        return jsonResponse(other);
      }
      return undefined;
    });
    const { rerender } = renderWithClient(<ProductDetail />);
    expect(
      await screen.findByRole("heading", { name: "Ceramic Mug" }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Add Ceramic Mug to cart" }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Increase quantity for Ceramic Mug",
      }),
    );
    expect(readQuantity()).toBe("2");

    paramsMock.id = "8";
    rerender(<ProductDetail />);

    expect(
      await screen.findByRole("heading", { name: "Second Mug" }),
    ).toBeInTheDocument();
    expect(readQuantity()).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: "Increase quantity for Second Mug",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add Second Mug to cart" }),
    ).toBeInTheDocument();

    paramsMock.id = "7";
    rerender(<ProductDetail />);

    expect(
      await screen.findByRole("heading", { name: "Ceramic Mug" }),
    ).toBeInTheDocument();
    expect(readQuantity()).toBe("2");
  });

  it("disables cart actions and shows no stepper or image for an out of stock product", async () => {
    mockFetch((url) =>
      url === "/api/products/7"
        ? jsonResponse({ ...product, stock: 0, image_url: null })
        : undefined,
    );
    renderWithClient(<ProductDetail />);

    expect(await screen.findByText("Out of Stock")).toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: "Ceramic Mug" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ceramic Mug is out of stock" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Buy Now" })).toBeDisabled();
    expect(
      screen.queryByRole("button", {
        name: "Decrease quantity for Ceramic Mug",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Increase quantity for Ceramic Mug",
      }),
    ).not.toBeInTheDocument();
    expect(readQuantity()).toBeNull();
  });
});

function readQuantity(): string | null {
  const node = document.querySelector('span[aria-live="polite"]');
  return node?.textContent ?? null;
}
