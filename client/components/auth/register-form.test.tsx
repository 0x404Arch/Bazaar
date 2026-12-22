import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RegisterForm } from "@/components/auth/register-form";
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
  usePathname: () => "/register",
}));

const alice: User = {
  id: 2,
  username: "alice",
  email: "alice@example.com",
  is_seller: false,
  is_staff: false,
};

function fill(username: string, email: string, password: string) {
  fireEvent.change(screen.getByLabelText("Username"), {
    target: { value: username },
  });
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: email },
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

describe("RegisterForm", () => {
  it("toggles password visibility", () => {
    mockAnonymousSession();
    renderWithClient(<RegisterForm />);

    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
  });

  it("shows required errors and does not call the API", async () => {
    const fetchMock = mockAnonymousSession();
    renderWithClient(<RegisterForm />);

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText("Username is required."),
    ).toBeInTheDocument();
    expect(screen.getByText("Email is required.")).toBeInTheDocument();
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/auth/register"),
    ).toBe(false);
  });

  it("validates email format and password length", async () => {
    const fetchMock = mockAnonymousSession();
    renderWithClient(<RegisterForm />);

    fill("alice", "not-an-email", "short");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText("Enter a valid email address."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Password must be at least 8 characters."),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/auth/register"),
    ).toBe(false);
  });

  it("maps DRF field errors onto the matching inputs", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/refresh")
        return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/register") {
        return jsonResponse(
          {
            username: ["A user with that username already exists."],
            password: ["This password is too common."],
          },
          400,
        );
      }
      return undefined;
    });
    renderWithClient(<RegisterForm />);

    fill("alice", "alice@example.com", "password123");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByText("A user with that username already exists."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This password is too common."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Username")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("registers, seeds the me cache and redirects home", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/refresh")
        return jsonResponse({ detail: "no" }, 401);
      if (url === "/api/auth/register") return jsonResponse(alice, 201);
      return undefined;
    });
    const { queryClient } = renderWithClient(<RegisterForm />);

    fill("alice", "alice@example.com", "secret123");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
    expect(queryClient.getQueryData(["me"])).toEqual(alice);

    const registerCall = fetchMock.mock.calls.find(
      ([url]) => url === "/api/auth/register",
    );
    expect(JSON.parse(registerCall?.[1]?.body as string)).toEqual({
      username: "alice",
      email: "alice@example.com",
      password: "secret123",
    });
  });

  it("redirects a visitor who is already signed in", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(alice) : undefined,
    );
    renderWithClient(<RegisterForm />);

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
  });

  it("links to the login page", async () => {
    mockAnonymousSession();
    renderWithClient(<RegisterForm />);

    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});
