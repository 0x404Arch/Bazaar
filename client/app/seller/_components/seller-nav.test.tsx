import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SellerNav } from "./seller-nav";
import { jsonResponse, mockFetch, renderWithClient } from "@/test/utils";

const { pathname } = vi.hoisted(() => ({ pathname: { current: "/" } }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
}));

const seller = {
  id: 2,
  username: "FreshMart",
  email: "fresh@example.com",
  is_seller: true,
  is_staff: false,
};

afterEach(() => {
  pathname.current = "/";
  vi.unstubAllGlobals();
});

describe("SellerNav", () => {
  it("links to the seller pages and marks the current one", async () => {
    pathname.current = "/seller/inventory";
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(seller) : undefined,
    );
    renderWithClient(<SellerNav />);

    const nav = await screen.findByRole("navigation", {
      name: "Seller tools",
    });
    expect(
      screen.getByRole("link", { name: "My products" }),
    ).toHaveAttribute("href", "/seller/products");
    expect(screen.getByRole("link", { name: "Inventory" })).toHaveAttribute(
      "href",
      "/seller/inventory",
    );
    expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute(
      "href",
      "/seller/orders",
    );
    expect(
      screen.getByRole("link", { name: "Inventory" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("link", { name: "My products" }),
    ).not.toHaveAttribute("aria-current");
    expect(nav).toBeInTheDocument();
  });

  it("shows a loading skeleton while the account is loading", async () => {
    let release!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    mockFetch((url) => (url === "/api/auth/me" ? pending : undefined));
    renderWithClient(<SellerNav />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading seller tools…",
    );
    expect(
      screen.queryByRole("navigation", { name: "Seller tools" }),
    ).not.toBeInTheDocument();

    release(jsonResponse(seller));
    expect(
      await screen.findByRole("navigation", { name: "Seller tools" }),
    ).toBeInTheDocument();
  });

  it("stays hidden for buyers", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/me"
        ? jsonResponse({ ...seller, is_seller: false })
        : undefined,
    );
    renderWithClient(<SellerNav />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(
      screen.queryByRole("navigation", { name: "Seller tools" }),
    ).not.toBeInTheDocument();
  });
});
