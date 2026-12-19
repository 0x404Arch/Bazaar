import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteHeader } from "@/components/site-header";
import { mockAnonymousSession, renderWithClient } from "@/test-utils";

const { pathname } = vi.hoisted(() => ({ pathname: { current: "/" } }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

afterEach(() => {
  pathname.current = "/";
  vi.unstubAllGlobals();
});

describe("SiteHeader", () => {
  it("renders the brand, nav, search, cart and login links", async () => {
    mockAnonymousSession();
    renderWithClient(<SiteHeader />);

    expect(screen.getByRole("link", { name: "Bazaar home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Become a Seller" })).toHaveAttribute(
      "href",
      "/account",
    );
    expect(
      screen.getByRole("searchbox", { name: "Search products" }),
    ).toHaveAttribute("placeholder", "Search for products…");

    // Categories is a placeholder until Phase 2, not a link or button yet.
    expect(screen.getByText("Categories")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /categories/i }),
    ).not.toBeInTheDocument();

    // Anonymous state resolves after the me query settles.
    expect(await screen.findByRole("link", { name: "Log in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("shows a cart button without a fake count badge", async () => {
    mockAnonymousSession();
    renderWithClient(<SiteHeader />);

    const cart = screen.getByRole("button", { name: "Cart" });
    expect(cart).toBeInTheDocument();
    expect(cart.textContent).toBe("");
  });

  it("marks Home as the current page only on /", async () => {
    mockAnonymousSession();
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
