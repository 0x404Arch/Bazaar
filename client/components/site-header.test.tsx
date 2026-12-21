import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteHeader } from "@/components/site-header";
import { useCartStore } from "@/lib/cart";
import { jsonResponse, mockFetch, renderWithClient } from "@/test-utils";

const { pathname } = vi.hoisted(() => ({ pathname: { current: "/" } }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const categories = [
  { id: 1, name: "Fresh Produce", slug: "fresh-produce" },
  { id: 2, name: "Fashion", slug: "fashion" },
];

function mockHeaderSession() {
  return mockFetch((url) => {
    if (url === "/api/categories") {
      return jsonResponse({
        count: categories.length,
        next: null,
        previous: null,
        results: categories,
      });
    }
    if (url === "/api/auth/me") {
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
}

afterEach(() => {
  pathname.current = "/";
  useCartStore.setState({ items: [] });
  window.localStorage.clear();
  useCartStore.persist.clearStorage();
  vi.unstubAllGlobals();
});

describe("SiteHeader", () => {
  it("renders the brand, nav, search, cart and login links", async () => {
    mockHeaderSession();
    renderWithClient(<SiteHeader />);

    expect(screen.getByRole("link", { name: "Bazaar home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Become a Seller" })).toHaveAttribute(
      "href",
      "/become-seller",
    );
    expect(
      screen.getByRole("searchbox", { name: "Search products" }),
    ).toHaveAttribute("placeholder", "Search for products…");

    // Anonymous state resolves after the me query settles.
    expect(await screen.findByRole("link", { name: "Log in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("submits the header search to the products page", () => {
    mockHeaderSession();
    renderWithClient(<SiteHeader />);

    const searchbox = screen.getByRole("searchbox", { name: "Search products" });
    expect(searchbox).toHaveAttribute("name", "search");
    expect(searchbox.closest("form")).toHaveAttribute("action", "/products");
  });

  it("opens the Categories menu with links from the API", async () => {
    mockHeaderSession();
    renderWithClient(<SiteHeader />);

    const trigger = screen.getByRole("button", { name: /categories/i });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });

    expect(
      await screen.findByRole("menuitem", { name: "All products" }),
    ).toHaveAttribute("href", "/products");
    expect(
      await screen.findByRole("menuitem", { name: "Fresh Produce" }),
    ).toHaveAttribute("href", "/products?category=fresh-produce");
    expect(screen.getByRole("menuitem", { name: "Fashion" })).toHaveAttribute(
      "href",
      "/products?category=fashion",
    );
  });

  it("links to the cart without a badge when the cart is empty", async () => {
    mockHeaderSession();
    renderWithClient(<SiteHeader />);

    const cart = screen.getByRole("link", { name: "Cart" });
    expect(cart).toHaveAttribute("href", "/cart");
    expect(cart.textContent).toBe("");
  });

  it("shows the item count on the cart link and badge", async () => {
    mockHeaderSession();
    useCartStore.setState({
      items: [
        {
          productId: 1,
          name: "Fresh Apples",
          price: "120.00",
          imageUrl: null,
          sellerUsername: "FreshMart",
          stock: 5,
          quantity: 2,
        },
      ],
    });
    renderWithClient(<SiteHeader />);

    const cart = screen.getByRole("link", { name: "Cart, 2 items" });
    expect(cart).toHaveAttribute("href", "/cart");
    expect(cart).toHaveTextContent("2");
  });

  it("marks Home as the current page only on /", async () => {
    mockHeaderSession();
    pathname.current = "/";
    const first = renderWithClient(<SiteHeader />);

    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    first.unmount();

    pathname.current = "/login";
    renderWithClient(<SiteHeader />);
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});
