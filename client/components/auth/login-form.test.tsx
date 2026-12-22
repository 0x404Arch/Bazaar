import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/components/auth/login-form";
import type { User } from "@/lib/auth";
import {
  jsonResponse,
  mockAnonymousSession,
  mockFetch,
  renderWithClient,
} from "@/test-utils";

const { routerMock } = vi.hoisted(() => ({
  routerMock: { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
  usePathname: () => "/login",
}));

const alice: User = {
  id: 1,
  username: "alice",
  email: "alice@example.com",
  is_seller: false,
  is_staff: false,
};

function fill(username: string, password: string) {
  fireEvent.change(screen.getByLabelText("Username"), {
    target: { value: username },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: password },
  });
}

beforeEach(() => {
  routerMock.replace.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LoginForm", () => {
  it("toggles password visibility", () => {
    mockAnonymousSession();
    renderWithClient(<LoginForm />);

    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
  });

  it("shows required errors and does not call the API", async () => {
    const fetchMock = mockAnonymousSession();
    renderWithClient(<LoginForm />);

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByText("Username is required."),
    ).toBeInTheDocument();
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/auth/login"),
    ).toBe(false);
  });

  it("shows the server error from a failed login", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/refresh")
        return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/login") {
        return jsonResponse({ detail: "Invalid username or password." }, 401);
      }
      return undefined;
    });
    renderWithClient(<LoginForm />);

    fill("alice", "wrongpass");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid username or password.",
    );
    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("logs in, seeds the me cache and redirects home", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/refresh")
        return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/login") return jsonResponse(alice);
      return undefined;
    });
    const { queryClient } = renderWithClient(<LoginForm />);

    fill(" alice ", "secret123");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
    expect(queryClient.getQueryData(["me"])).toEqual(alice);

    const loginCall = fetchMock.mock.calls.find(
      ([url]) => url === "/api/auth/login",
    );
    expect(JSON.parse(loginCall?.[1]?.body as string)).toEqual({
      username: "alice",
      password: "secret123",
    });
  });

  it("disables submit while pending so a double click posts once", async () => {
    let release!: (response: Response) => void;
    const gate = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/refresh")
        return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/login") return gate;
      return undefined;
    });
    renderWithClient(<LoginForm />);

    fill("alice", "secret123");
    const submit = screen.getByRole("button", { name: "Sign in" });
    fireEvent.click(submit);
    fireEvent.click(submit);

    const pending = await screen.findByRole("button", { name: "Signing in…" });
    expect(pending).toBeDisabled();
    expect(
      fetchMock.mock.calls.filter(([url]) => url === "/api/auth/login"),
    ).toHaveLength(1);

    release(jsonResponse(alice));
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
  });

  it("redirects a visitor who is already signed in", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(alice) : undefined,
    );
    renderWithClient(<LoginForm />);

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
  });

  it("links to the register page", async () => {
    mockAnonymousSession();
    renderWithClient(<LoginForm />);

    expect(
      screen.getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", "/register");
  });
});
