import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SellerNav } from "./seller-nav";
import type { User } from "@/features/auth/types";
import { jsonResponse, mockFetch, renderWithClient } from "@/test/utils";

const { pathname } = vi.hoisted(() => ({ pathname: { current: "/" } }));

vi.mock("next/navigation", () => ({
  usePathname: () => pathname.current,
}));

const seller: User = {
  id: 2,
  username: "FreshMart",
  email: "fresh@example.com",
  is_seller: true,
  is_staff: false,
  staff_permissions: [],
};

const buyer: User = {
  ...seller,
  username: "alice",
  is_seller: false,
};

function staff(permissions: User["staff_permissions"]): User {
  return { ...buyer, id: 3, username: "helper", staff_permissions: permissions };
}

function mockSession(user: User) {
  return mockFetch((url) =>
    url === "/api/auth/me" ? jsonResponse(user) : undefined,
  );
}

function navLinkLabels() {
  const nav = screen.getByRole("navigation", { name: "Seller tools" });
  return Array.from(nav.querySelectorAll("a")).map((link) =>
    link.textContent?.trim(),
  );
}

afterEach(() => {
  pathname.current = "/";
  vi.unstubAllGlobals();
});

describe("SellerNav", () => {
  it("links a seller to all five seller pages in order and marks the current one", async () => {
    pathname.current = "/seller/inventory";
    mockSession(seller);
    renderWithClient(<SellerNav />);

    const nav = await screen.findByRole("navigation", {
      name: "Seller tools",
    });
    expect(navLinkLabels()).toEqual([
      "Overall",
      "My products",
      "Inventory",
      "Orders",
      "My Staff",
    ]);
    expect(screen.getByRole("link", { name: "Overall" })).toHaveAttribute(
      "href",
      "/seller/overview",
    );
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
    expect(screen.getByRole("link", { name: "My Staff" })).toHaveAttribute(
      "href",
      "/seller/staff",
    );
    expect(
      screen.getByRole("link", { name: "Inventory" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("link", { name: "My products" }),
    ).not.toHaveAttribute("aria-current");
    expect(nav).toBeInTheDocument();
  });

  it("marks the Overall tab active on the overview page", async () => {
    pathname.current = "/seller/overview";
    mockSession(seller);
    renderWithClient(<SellerNav />);

    expect(
      await screen.findByRole("link", { name: "Overall" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("link", { name: "My products" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("shows only product tabs to staff who can manage products", async () => {
    mockSession(staff(["manage_products"]));
    renderWithClient(<SellerNav />);

    await screen.findByRole("navigation", { name: "Seller tools" });
    expect(navLinkLabels()).toEqual(["My products", "Inventory"]);
    expect(screen.getByRole("link", { name: "My products" })).toHaveAttribute(
      "href",
      "/seller/products",
    );
    expect(screen.getByRole("link", { name: "Inventory" })).toHaveAttribute(
      "href",
      "/seller/inventory",
    );
  });

  it("shows only the Orders tab to staff who can manage orders", async () => {
    mockSession(staff(["manage_orders"]));
    renderWithClient(<SellerNav />);

    await screen.findByRole("navigation", { name: "Seller tools" });
    expect(navLinkLabels()).toEqual(["Orders"]);
  });

  it("shows product and order tabs to staff with both permissions", async () => {
    mockSession(staff(["manage_products", "manage_orders"]));
    renderWithClient(<SellerNav />);

    await screen.findByRole("navigation", { name: "Seller tools" });
    expect(navLinkLabels()).toEqual(["My products", "Inventory", "Orders"]);
  });

  it("shows a loading skeleton with five placeholder tabs while the account loads", async () => {
    let release!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    mockFetch((url) => (url === "/api/auth/me" ? pending : undefined));
    const { container } = renderWithClient(<SellerNav />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading seller tools…",
    );
    expect(
      container.querySelectorAll(".animate-pulse"),
    ).toHaveLength(5);
    expect(
      screen.queryByRole("navigation", { name: "Seller tools" }),
    ).not.toBeInTheDocument();

    release(jsonResponse(seller));
    expect(
      await screen.findByRole("navigation", { name: "Seller tools" }),
    ).toBeInTheDocument();
  });

  it("stays hidden for buyers", async () => {
    const fetchMock = mockSession(buyer);
    const { queryClient } = renderWithClient(<SellerNav />);

    await waitFor(() => expect(queryClient.getQueryData(["me"])).toEqual(buyer));
    expect(fetchMock).toHaveBeenCalled();
    expect(
      screen.queryByRole("navigation", { name: "Seller tools" }),
    ).not.toBeInTheDocument();
  });
});
