import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountView } from "./account-view";
import type { User } from "@/features/auth/types";
import { mockAnonymousSession, mockFetch, jsonResponse, noContentResponse, renderWithClient } from "@/test/utils";

const { routerMock } = vi.hoisted(() => ({
  routerMock: { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => "/account",
}));

const buyer: User = {
  id: 1,
  username: "alice",
  email: "alice@example.com",
  is_seller: false,
  is_staff: false,
  staff_permissions: [],
};

function signedIn(user: User) {
  return mockFetch((url) => {
    if (url === "/api/auth/me") return jsonResponse(user);
    if (url === "/api/auth/logout") return noContentResponse();
    return undefined;
  });
}

beforeEach(() => {
  routerMock.replace.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AccountView", () => {
  it("sends anonymous visitors to the login page and renders nothing", async () => {
    mockAnonymousSession();
    const { container } = renderWithClient(<AccountView />);

    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/login"),
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a buyer with only the Buyer badge and the onboarding note", async () => {
    signedIn(buyer);
    renderWithClient(<AccountView />);

    expect(await screen.findByText("alice")).toBeInTheDocument();
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    expect(screen.getByText("Buyer")).toBeInTheDocument();
    expect(screen.queryByText("Seller")).not.toBeInTheDocument();
    expect(screen.queryByText("Admin")).not.toBeInTheDocument();
    expect(screen.getByText(/onboarded by an admin/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
  });

  it("shows Seller alongside Buyer for a seller", async () => {
    signedIn({ ...buyer, is_seller: true });
    renderWithClient(<AccountView />);

    expect(await screen.findByText("Seller")).toBeInTheDocument();
    expect(screen.getByText("Buyer")).toBeInTheDocument();
    expect(screen.queryByText("Admin")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/onboarded by an admin/i),
    ).not.toBeInTheDocument();
  });

  it("shows Admin alongside Buyer for a staff user", async () => {
    signedIn({ ...buyer, is_staff: true });
    renderWithClient(<AccountView />);

    expect(await screen.findByText("Admin")).toBeInTheDocument();
    expect(screen.getByText("Buyer")).toBeInTheDocument();
    expect(screen.queryByText("Seller")).not.toBeInTheDocument();
  });

  it("logs out and returns home", async () => {
    const fetchMock = signedIn(buyer);
    renderWithClient(<AccountView />);

    fireEvent.click(await screen.findByRole("button", { name: "Log out" }));

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
    expect(routerMock.replace).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/auth/logout",
    );
  });

  it("does not redirect to login when another component clears the session", async () => {
    signedIn(buyer);
    const { queryClient } = renderWithClient(<AccountView />);

    expect(await screen.findByText("alice")).toBeInTheDocument();

    act(() => {
      queryClient.setQueryData(["me"], null);
    });

    await waitFor(() =>
      expect(screen.queryByText("alice")).not.toBeInTheDocument(),
    );
    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("offers a retry when loading the account fails", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(buyer);
      }
      return undefined;
    });
    renderWithClient(<AccountView />);

    expect(
      await screen.findByText("Could not load your account"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("alice")).toBeInTheDocument();
  });
});
