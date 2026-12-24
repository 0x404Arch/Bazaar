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

  it("bounds the quantity stepper by stock and adds the chosen quantity to the cart", async () => {
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    renderWithClient(<ProductDetail />);

    const increase = await screen.findByRole("button", {
      name: "Increase quantity",
    });
    const decrease = screen.getByRole("button", { name: "Decrease quantity" });
    expect(decrease).toBeDisabled();

    fireEvent.click(increase);
    expect(screen.getByText("2")).toBeInTheDocument();
    fireEvent.click(increase);
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(increase).toBeDisabled();

    fireEvent.click(decrease);
    expect(screen.getByText("2")).toBeInTheDocument();

    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();

    fireEvent.click(
      screen.getByRole("button", { name: "Add Ceramic Mug to cart" }),
    );
    expect(status).toHaveTextContent("Added 2 × Ceramic Mug to your cart.");
    expect(useCartStore.getState().items).toEqual([
      {
        productId: 7,
        name: "Ceramic Mug",
        price: "299.00",
        imageUrl: "/media/products/mug.jpg",
        sellerUsername: "HomeEssentials",
        stock: 3,
        quantity: 2,
      },
    ]);
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("adds the chosen quantity and opens the cart on Buy Now", async () => {
    mockFetch((url) =>
      url === "/api/products/7" ? jsonResponse(product) : undefined,
    );
    renderWithClient(<ProductDetail />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Increase quantity" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Buy Now" }));

    expect(routerMock.push).toHaveBeenCalledWith("/cart");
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

  it("resets quantity when navigating to another product", async () => {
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

    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    expect(
      screen.getByText("2", { selector: 'span[aria-live="polite"]' }),
    ).toBeInTheDocument();

    paramsMock.id = "8";
    rerender(<ProductDetail />);

    expect(
      await screen.findByRole("heading", { name: "Second Mug" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("1", { selector: 'span[aria-live="polite"]' }),
    ).toBeInTheDocument();
  });

  it("disables cart actions and shows no image for an out of stock product", async () => {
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
      screen.getByRole("button", { name: "Increase quantity" }),
    ).toBeDisabled();
  });
});
