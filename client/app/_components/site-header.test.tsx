import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteHeader } from "./site-header";
import { useCartStore } from "@/features/cart/store";
import { jsonResponse, mockFetch, renderWithClient } from "@/test/utils";

const { pathname, searchParams } = vi.hoisted(() => ({
  pathname: { current: "/" },
  searchParams: { current: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
  useSearchParams: () => searchParams.current,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const categories = [
  { id: 1, name: "Fresh Produce", slug: "fresh-produce" },
  { id: 2, name: "Fashion", slug: "fashion" },
];

const seller = {
  id: 2,
  username: "FreshMart",
  email: "fresh@example.com",
  is_seller: true,
  is_staff: false,
  staff_permissions: [],
};

const categoriesPage = {
  count: categories.length,
  next: null,
  previous: null,
  results: categories,
};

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
  searchParams.current = new URLSearchParams();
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
    expect(
      await screen.findByRole("link", { name: "Become a Seller" }),
    ).toHaveAttribute("href", "/become-seller");
    expect(
      screen.getByRole("searchbox", { name: "Search products" }),
    ).toHaveAttribute("placeholder", "Search for products…");

    // Anonymous state resolves after the me query settles.
    expect(await screen.findByRole("link", { name: "Log in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("hides the Become a Seller entry while the session is loading", async () => {
    let releaseMe!: (response: Response) => void;
    const mePending = new Promise<Response>((resolve) => {
      releaseMe = resolve;
    });
    mockFetch((url) => {
      if (url === "/api/categories") return jsonResponse(categoriesPage);
      if (url === "/api/auth/me") return mePending;
      if (url === "/api/auth/refresh") {
        return jsonResponse({ detail: "Refresh token missing." }, 401);
      }
      return undefined;
    });
    renderWithClient(<SiteHeader />);

    expect(
      screen.queryByRole("link", { name: "Become a Seller" }),
    ).not.toBeInTheDocument();

    releaseMe(
      jsonResponse(
        { detail: "Authentication credentials were not provided." },
        401,
      ),
    );
    expect(
      await screen.findByRole("link", { name: "Become a Seller" }),
    ).toHaveAttribute("href", "/become-seller");
  });

  it("hides the Become a Seller entry for sellers", async () => {
    mockFetch((url) => {
      if (url === "/api/categories") return jsonResponse(categoriesPage);
      if (url === "/api/auth/me") return jsonResponse(seller);
      return undefined;
    });
    renderWithClient(<SiteHeader />);

    expect(
      await screen.findByRole("button", {
        name: "Account menu for FreshMart",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Become a Seller" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const popup = await screen.findByRole("dialog", { name: "Menu" });
    const nav = within(popup).getByRole("navigation", { name: "Mobile" });
    expect(
      within(nav).queryByRole("link", { name: "Become a Seller" }),
    ).not.toBeInTheDocument();
  });

  it("submits the header search to the products page", () => {
    mockHeaderSession();
    renderWithClient(<SiteHeader />);

    const searchbox = screen.getByRole("searchbox", { name: "Search products" });
    expect(searchbox).toHaveAttribute("name", "search");
    expect(searchbox.closest("form")).toHaveAttribute("action", "/products");
  });

  it("opens the mobile menu with search, links and categories", async () => {
    mockHeaderSession();
    renderWithClient(<SiteHeader />);

    // Closed state mounts nothing extra.
    expect(
      screen.queryByRole("navigation", { name: "Mobile" }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("searchbox")).toHaveLength(1);

    const trigger = screen.getByRole("button", { name: "Menu" });
    fireEvent.click(trigger);

    const popup = await screen.findByRole("dialog", { name: "Menu" });
    const search = within(popup).getByRole("searchbox", {
      name: "Search products",
    });
    expect(search).toHaveAttribute("name", "search");
    expect(search.closest("form")).toHaveAttribute("action", "/products");

    const nav = within(popup).getByRole("navigation", { name: "Mobile" });
    expect(within(nav).getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(within(nav).getByRole("link", { name: "Home" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      await within(nav).findByRole("link", { name: "Become a Seller" }),
    ).toHaveAttribute("href", "/become-seller");
    expect(
      within(nav).getByRole("link", { name: "All products" }),
    ).toHaveAttribute("href", "/products");
    expect(
      await within(nav).findByRole("link", { name: "Fresh Produce" }),
    ).toHaveAttribute("href", "/products?category=fresh-produce");
    expect(
      within(nav).getByRole("link", { name: "Fashion" }),
    ).toHaveAttribute("href", "/products?category=fashion");

    fireEvent.click(trigger);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("announces category loading in the mobile menu", async () => {
    mockFetch((url) => {
      if (url === "/api/categories") return new Promise<Response>(() => {});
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
    renderWithClient(<SiteHeader />);

    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const popup = await screen.findByRole("dialog", { name: "Menu" });

    expect(within(popup).getByRole("status")).toHaveTextContent(
      "Loading categories…",
    );
  });

  it("retries mobile categories after an error", async () => {
    let fail = true;
    mockFetch((url) => {
      if (url === "/api/categories") {
        return fail
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse({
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
    renderWithClient(<SiteHeader />);

    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const popup = await screen.findByRole("dialog", { name: "Menu" });
    const nav = within(popup).getByRole("navigation", { name: "Mobile" });

    expect(
      await within(nav).findByText("Could not load categories."),
    ).toBeInTheDocument();
    fail = false;
    fireEvent.click(within(nav).getByRole("button", { name: "Try again" }));

    expect(
      await within(nav).findByRole("link", { name: "Fresh Produce" }),
    ).toHaveAttribute("href", "/products?category=fresh-produce");
  });

  it("marks the active category in the mobile menu", async () => {
    mockHeaderSession();
    pathname.current = "/products";
    searchParams.current = new URLSearchParams("category=fashion");
    renderWithClient(<SiteHeader />);

    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const popup = await screen.findByRole("dialog", { name: "Menu" });
    const nav = within(popup).getByRole("navigation", { name: "Mobile" });

    expect(
      await within(nav).findByRole("link", { name: "Fashion" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(nav).getByRole("link", { name: "Fresh Produce" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      within(nav).getByRole("link", { name: "All products" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      within(nav).getByRole("link", { name: "Home" }),
    ).not.toHaveAttribute("aria-current");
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

  it("retries the Categories menu after an error", async () => {
    let fail = true;
    mockFetch((url) => {
      if (url === "/api/categories") {
        return fail
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse({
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
    renderWithClient(<SiteHeader />);

    const trigger = screen.getByRole("button", { name: /categories/i });
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });

    expect(
      await screen.findByText("Could not load categories."),
    ).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("menuitem", { name: "Fresh Produce" }),
    ).toHaveAttribute("href", "/products?category=fresh-produce");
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
        {
          productId: 2,
          name: "Bananas",
          price: "60.00",
          imageUrl: null,
          sellerUsername: "GreenGrocer",
          stock: 5,
          quantity: 1,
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
