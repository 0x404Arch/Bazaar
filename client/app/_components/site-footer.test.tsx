import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteFooter } from "./site-footer";
import {
  jsonResponse,
  mockAnonymousSession,
  mockFetch,
  renderWithClient,
} from "@/test/utils";

const seller = {
  id: 2,
  username: "FreshMart",
  email: "fresh@example.com",
  is_seller: true,
  is_staff: false,
  staff_permissions: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SiteFooter", () => {
  it("renders the brand, honest links and copyright", async () => {
    mockAnonymousSession();
    renderWithClient(<SiteFooter />);

    const footer = screen.getByRole("contentinfo");
    expect(footer).toBeInTheDocument();

    expect(
      screen.getByRole("link", {
        name: "Bazaar — Local Markets. Online.",
      }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByText("Local Markets. Online.")).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Footer" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "About Us" })).toHaveAttribute(
      "href",
      "/about",
    );
    expect(
      await screen.findByRole("link", { name: "Sell on Bazaar" }),
    ).toHaveAttribute("href", "/become-seller");
    expect(screen.getByRole("link", { name: "Help" })).toHaveAttribute(
      "href",
      "/help",
    );
    expect(screen.getByRole("link", { name: "Contact" })).toHaveAttribute(
      "href",
      "/contact",
    );

    expect(
      screen.getByText("© 2026 Bazaar. All rights reserved."),
    ).toBeInTheDocument();

    // Social circles are decorative: only the brand and four footer links navigate.
    expect(screen.getAllByRole("link")).toHaveLength(5);
    expect(screen.getAllByText("|")).toHaveLength(3);
  });

  it("hides Sell on Bazaar for sellers and keeps separators intact", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(seller) : undefined,
    );
    const { queryClient } = renderWithClient(<SiteFooter />);

    await waitFor(() =>
      expect(queryClient.getQueryData(["me"])).toEqual(seller),
    );
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(
      screen.queryByRole("link", { name: "Sell on Bazaar" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "About Us" })).toHaveAttribute(
      "href",
      "/about",
    );
    expect(screen.getByRole("link", { name: "Help" })).toHaveAttribute(
      "href",
      "/help",
    );
    expect(screen.getByRole("link", { name: "Contact" })).toHaveAttribute(
      "href",
      "/contact",
    );
    expect(screen.getAllByText("|")).toHaveLength(2);
  });
});
