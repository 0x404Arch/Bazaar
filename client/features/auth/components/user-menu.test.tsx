import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountView } from "./account-view";
import { UserMenu } from "./user-menu";
import { jsonResponse, mockAnonymousSession, mockFetch, noContentResponse, renderWithClient } from "@/test/utils";

const { routerMock } = vi.hoisted(() => ({
  routerMock: { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => "/",
}));

const alice = {
  id: 1,
  username: "alice",
  email: "alice@example.com",
  is_seller: false,
  is_staff: false,
  staff_permissions: [],
};

beforeEach(() => {
  routerMock.replace.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("UserMenu", () => {
  it("links anonymous visitors to the login page", async () => {
    mockAnonymousSession();
    renderWithClient(<UserMenu />);

    const login = await screen.findByRole("link", { name: "Log in" });
    expect(login).toHaveAttribute("href", "/login");
  });

  it("shows the account menu for a signed-in user", async () => {
    mockFetch((url) => (url === "/api/auth/me" ? jsonResponse(alice) : undefined));
    renderWithClient(<UserMenu />);

    const trigger = await screen.findByRole("button", {
      name: "Account menu for alice",
    });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(screen.queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
  });

  it("hides the seller dashboard entry for buyers", async () => {
    mockFetch((url) => (url === "/api/auth/me" ? jsonResponse(alice) : undefined));
    renderWithClient(<UserMenu />);

    const trigger = await screen.findByRole("button", {
      name: "Account menu for alice",
    });
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });

    expect(await screen.findByText("Signed in as alice")).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: /seller dashboard/i }),
    ).not.toBeInTheDocument();
  });

  it("sends sellers to the overview from the seller dashboard entry", async () => {
    mockFetch((url) =>
      url === "/api/auth/me"
        ? jsonResponse({ ...alice, is_seller: true })
        : undefined,
    );
    renderWithClient(<UserMenu />);

    const trigger = await screen.findByRole("button", {
      name: "Account menu for alice",
    });
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });

    expect(
      await screen.findByRole("menuitem", { name: /seller dashboard/i }),
    ).toHaveAttribute("href", "/seller/overview");
  });

  it("sends product staff to their first permitted tab", async () => {
    mockFetch((url) =>
      url === "/api/auth/me"
        ? jsonResponse({
            ...alice,
            staff_permissions: ["manage_products", "manage_orders"],
          })
        : undefined,
    );
    renderWithClient(<UserMenu />);

    const trigger = await screen.findByRole("button", {
      name: "Account menu for alice",
    });
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });

    expect(
      await screen.findByRole("menuitem", { name: /seller dashboard/i }),
    ).toHaveAttribute("href", "/seller/products");
  });

  it("sends order-only staff to the orders tab", async () => {
    mockFetch((url) =>
      url === "/api/auth/me"
        ? jsonResponse({ ...alice, staff_permissions: ["manage_orders"] })
        : undefined,
    );
    renderWithClient(<UserMenu />);

    const trigger = await screen.findByRole("button", {
      name: "Account menu for alice",
    });
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });

    expect(
      await screen.findByRole("menuitem", { name: /seller dashboard/i }),
    ).toHaveAttribute("href", "/seller/orders");
  });

  it("offers a retry when loading the account fails", async () => {
    let fail = true;
    mockFetch((url) => {
      if (url === "/api/auth/me") {
        return fail
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(alice);
      }
      return undefined;
    });
    renderWithClient(<UserMenu />);

    const retry = await screen.findByRole("button", {
      name: "Retry loading account",
    });
    fail = false;
    fireEvent.click(retry);

    expect(
      await screen.findByRole("button", { name: "Account menu for alice" }),
    ).toBeInTheDocument();
  });

  it("opens the menu and logs out", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(alice);
      if (url === "/api/auth/logout") return noContentResponse();
      return undefined;
    });
    renderWithClient(<UserMenu />);

    const trigger = await screen.findByRole("button", {
      name: "Account menu for alice",
    });
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });

    expect(await screen.findByText("Signed in as alice")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /account/i })).toHaveAttribute(
      "href",
      "/account",
    );
    expect(
      screen.getByRole("menuitem", { name: /my orders/i }),
    ).toHaveAttribute("href", "/orders");

    fireEvent.click(screen.getByRole("menuitem", { name: /log out/i }));

    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/"),
    );
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/auth/logout",
    );
  });

  it("navigates home once when logging out with AccountView mounted", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(alice);
      if (url === "/api/auth/logout") return noContentResponse();
      return undefined;
    });
    renderWithClient(
      <>
        <UserMenu />
        <AccountView />
      </>,
    );

    const trigger = await screen.findByRole("button", {
      name: "Account menu for alice",
    });
    expect(await screen.findByText("alice")).toBeInTheDocument();
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /log out/i }));

    await waitFor(() =>
      expect(routerMock.replace).toHaveBeenCalledWith("/"),
    );
    expect(routerMock.replace).toHaveBeenCalledTimes(1);
  });
});
