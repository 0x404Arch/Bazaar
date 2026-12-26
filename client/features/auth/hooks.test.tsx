import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  meKey,
  useLogin,
  useLogout,
  useMe,
  useRegister,
  useShowBecomeSeller,
} from "./hooks";
import type { User } from "./types";
import {
  createTestQueryClient,
  jsonResponse,
  mockAnonymousSession,
  mockFetch,
  noContentResponse,
} from "@/test/utils";

const user: User = {
  id: 1,
  username: "alice",
  email: "alice@example.com",
  is_seller: false,
  is_staff: false,
  staff_permissions: [],
};

function wrapperFor() {
  const queryClient = createTestQueryClient();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return { queryClient, wrapper: Wrapper };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useMe", () => {
  it("returns the user from /api/auth/me", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(user) : undefined,
    );
    const { wrapper } = wrapperFor();

    const { result } = renderHook(() => useMe(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(user);
  });

  it("returns null when the session is anonymous", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") {
        return jsonResponse({ detail: "Unauthorized" }, 401);
      }
      if (url === "/api/auth/refresh") {
        return jsonResponse({ detail: "Refresh token missing." }, 401);
      }
      return undefined;
    });
    const { wrapper } = wrapperFor();

    const { result } = renderHook(() => useMe(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it("surfaces other errors as a query error", async () => {
    mockFetch((url) =>
      url === "/api/auth/me"
        ? jsonResponse({ detail: "boom" }, 500)
        : undefined,
    );
    const { wrapper } = wrapperFor();

    const { result } = renderHook(() => useMe(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});

describe("useShowBecomeSeller", () => {
  it("stays hidden while the session is loading", () => {
    mockFetch((url) =>
      url === "/api/auth/me"
        ? new Promise<Response>(() => {})
        : undefined,
    );
    const { wrapper } = wrapperFor();

    const { result } = renderHook(() => useShowBecomeSeller(), { wrapper });

    expect(result.current).toBe(false);
  });

  it("shows for anonymous visitors once the session settles", async () => {
    mockAnonymousSession();
    const { wrapper } = wrapperFor();

    const { result } = renderHook(() => useShowBecomeSeller(), { wrapper });

    await waitFor(() => expect(result.current).toBe(true));
  });

  it("shows for signed-in buyers", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(user) : undefined,
    );
    const { wrapper } = wrapperFor();

    const { result } = renderHook(() => useShowBecomeSeller(), { wrapper });

    await waitFor(() => expect(result.current).toBe(true));
  });

  it("hides for sellers", async () => {
    const seller: User = { ...user, is_seller: true };
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(seller) : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();

    const { result } = renderHook(() => useShowBecomeSeller(), { wrapper });

    await waitFor(() => expect(queryClient.getQueryData(meKey)).toEqual(seller));
    expect(result.current).toBe(false);
  });

  it("hides when loading the session fails", async () => {
    mockFetch((url) =>
      url === "/api/auth/me"
        ? jsonResponse({ detail: "boom" }, 500)
        : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();

    const { result } = renderHook(() => useShowBecomeSeller(), { wrapper });

    await waitFor(() =>
      expect(queryClient.getQueryState(meKey)?.status).toBe("error"),
    );
    expect(result.current).toBe(false);
  });
});

describe("auth mutations", () => {
  it("login posts credentials and seeds the me cache", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/login" ? jsonResponse(user) : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();

    const { result } = renderHook(() => useLogin(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        username: "alice",
        password: "secret123",
      });
    });

    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/login");
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toEqual({
      username: "alice",
      password: "secret123",
    });
    expect(queryClient.getQueryData(meKey)).toEqual(user);
  });

  it("register posts the new account and seeds the me cache", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/register" ? jsonResponse(user, 201) : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();

    const { result } = renderHook(() => useRegister(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        username: "alice",
        email: "alice@example.com",
        password: "secret123",
      });
    });

    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/register");
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toEqual({
      username: "alice",
      email: "alice@example.com",
      password: "secret123",
    });
    expect(queryClient.getQueryData(meKey)).toEqual(user);
  });

  it("logout posts to /api/auth/logout and clears the me cache", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/logout" ? noContentResponse() : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();
    queryClient.setQueryData(meKey, user);

    const { result } = renderHook(() => useLogout(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/logout");
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
    expect(queryClient.getQueryData(meKey)).toBeNull();
  });

  it("logout keeps the me cache when the request fails", async () => {
    mockFetch((url) =>
      url === "/api/auth/logout"
        ? jsonResponse({ detail: "boom" }, 500)
        : undefined,
    );
    const { queryClient, wrapper } = wrapperFor();
    queryClient.setQueryData(meKey, user);

    const { result } = renderHook(() => useLogout(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toThrow();
    });

    expect(queryClient.getQueryData(meKey)).toEqual(user);
  });
});
