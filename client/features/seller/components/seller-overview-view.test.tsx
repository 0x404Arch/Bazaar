import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SellerOverviewView } from "./seller-overview-view";
import type { User } from "@/features/auth/types";
import type { SellerOverview } from "../types";
import { jsonResponse, mockFetch, renderWithClient } from "@/test/utils";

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
  id: 1,
  username: "alice",
  is_seller: false,
};

const staffUser: User = {
  ...buyer,
  id: 3,
  username: "helper",
  staff_permissions: ["manage_products"],
};

const overview: SellerOverview = {
  products: { total: 3, low_stock: 1, out_of_stock: 0 },
  orders: { total: 2 },
  items: { pending: 1, confirmed: 0, shipped: 0, delivered: 1, cancelled: 0 },
  delivered_revenue: "200.00",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SellerOverviewView", () => {
  it("shows a loading skeleton while the overview loads", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/overview") {
        return new Promise<Response>(() => {});
      }
      return undefined;
    });
    renderWithClient(<SellerOverviewView />);

    expect(await screen.findByText("Loading your overview…")).toBeInTheDocument();
  });

  it("offers a retry when loading the overview fails", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/overview") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(overview);
      }
      return undefined;
    });
    renderWithClient(<SellerOverviewView />);

    expect(
      await screen.findByText("Could not load your overview"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("group", { name: "Products total" }),
    ).toBeInTheDocument();
  });

  it("shows product, order, status and revenue stats including zeros", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/overview") return jsonResponse(overview);
      return undefined;
    });
    renderWithClient(<SellerOverviewView />);

    expect(
      within(
        await screen.findByRole("group", { name: "Products total" }),
      ).getByText("3"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("group", { name: "Low stock" })).getByText("1"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("group", { name: "Out of stock" })).getByText(
        "0",
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("group", { name: "Orders" })).getByText("2"),
    ).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("group", { name: "Delivered revenue" }),
      ).getByText("₹200"),
    ).toBeInTheDocument();

    const items = screen.getByRole("group", { name: "Items by status" });
    const detailFor = (label: string) =>
      within(items).getByText(label).nextElementSibling;
    expect(detailFor("Pending")).toHaveTextContent("1");
    expect(detailFor("Confirmed")).toHaveTextContent("0");
    expect(detailFor("Shipped")).toHaveTextContent("0");
    expect(detailFor("Delivered")).toHaveTextContent("1");
    expect(detailFor("Cancelled")).toHaveTextContent("0");
  });

  it("shows zero revenue in rupees for a new shop", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/overview") {
        return jsonResponse({
          products: { total: 0, low_stock: 0, out_of_stock: 0 },
          orders: { total: 0 },
          items: {
            pending: 0,
            confirmed: 0,
            shipped: 0,
            delivered: 0,
            cancelled: 0,
          },
          delivered_revenue: "0.00",
        });
      }
      return undefined;
    });
    renderWithClient(<SellerOverviewView />);

    expect(
      within(
        await screen.findByRole("group", { name: "Delivered revenue" }),
      ).getByText("₹0"),
    ).toBeInTheDocument();
  });

  it("shows the buyer gate to buyers", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(buyer) : undefined,
    );
    renderWithClient(<SellerOverviewView />);

    expect(
      await screen.findByText("Only sellers can use seller tools"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "How to become a seller" }),
    ).toHaveAttribute("href", "/become-seller");
    expect(
      screen.queryByText("Loading your overview…"),
    ).not.toBeInTheDocument();
  });

  it("blocks vendor staff from the owner-only overview", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(staffUser) : undefined,
    );
    renderWithClient(<SellerOverviewView />);

    expect(
      await screen.findByText("You don't have access to this section"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "How to become a seller" }),
    ).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.map(([url]) => url),
    ).not.toContain("/api/seller/overview");
  });
});
