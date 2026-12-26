import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BecomeSellerView } from "./become-seller-view";
import type { User } from "@/features/auth/types";
import { jsonResponse, mockAnonymousSession, mockFetch, renderWithClient } from "@/test/utils";

const user: User = {
  id: 1,
  username: "alice",
  email: "alice@example.com",
  is_seller: false,
  is_staff: false,
  staff_permissions: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BecomeSellerView", () => {
  it("explains admin onboarding to anonymous visitors", async () => {
    mockAnonymousSession();
    renderWithClient(<BecomeSellerView />);

    expect(
      screen.getByRole("heading", { name: "Become a Seller" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/An admin enables seller access/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", "/register");
    expect(
      screen.queryByRole("link", { name: "Go to my products" }),
    ).not.toBeInTheDocument();
  });

  it("links sellers to their products page", async () => {
    mockFetch((url) =>
      url === "/api/auth/me"
        ? jsonResponse({ ...user, is_seller: true })
        : undefined,
    );
    renderWithClient(<BecomeSellerView />);

    expect(
      await screen.findByRole("link", { name: "Go to my products" }),
    ).toHaveAttribute("href", "/seller/products");
  });

  it("tells a signed-in buyer to ask an admin", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(user) : undefined,
    );
    renderWithClient(<BecomeSellerView />);

    expect(
      await screen.findByText(/Ask an admin to enable seller access/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Create an account" }),
    ).not.toBeInTheDocument();
  });

  it("offers a retry when loading the account fails", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse({ ...user, is_seller: true });
      }
      return undefined;
    });
    renderWithClient(<BecomeSellerView />);

    expect(
      await screen.findByText("Could not load your account"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByRole("link", { name: "Go to my products" }),
    ).toHaveAttribute("href", "/seller/products");
  });
});
