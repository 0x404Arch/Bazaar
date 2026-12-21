import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch, beginLogout, refreshSession } from "@/lib/api";
import {
  jsonResponse,
  mockFetch,
  noContentResponse,
} from "@/test-utils";

const user = { id: 1, username: "alice", email: "a@b.c" };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("refreshes once and retries after a 401", async () => {
    let meCalls = 0;
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/refresh") {
        return jsonResponse({ detail: "ok" });
      }
      if (url === "/api/auth/me") {
        meCalls += 1;
        return meCalls === 1
          ? jsonResponse({ detail: "Token expired" }, 401)
          : jsonResponse(user);
      }
      return undefined;
    });

    await expect(apiFetch("/api/auth/me")).resolves.toEqual(user);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/auth/me",
      "/api/auth/refresh",
      "/api/auth/me",
    ]);
  });

  it("does not loop when the refresh fails", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/refresh") {
        return jsonResponse({ detail: "Refresh token missing." }, 401);
      }
      if (url === "/api/auth/me") {
        return jsonResponse({ detail: "Unauthorized" }, 401);
      }
      return undefined;
    });

    await expect(apiFetch("/api/auth/me")).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry more than once when the retry is still 401", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/refresh") {
        return jsonResponse({ detail: "ok" });
      }
      if (url === "/api/auth/me") {
        return jsonResponse({ detail: "Unauthorized" }, 401);
      }
      return undefined;
    });

    await expect(apiFetch("/api/auth/me")).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock.mock.calls.filter(([u]) => u === "/api/auth/me")).toHaveLength(2);
    expect(
      fetchMock.mock.calls.filter(([u]) => u === "/api/auth/refresh"),
    ).toHaveLength(1);
  });

  it("shares a single refresh between concurrent 401s", async () => {
    let releaseRefresh!: (response: Response) => void;
    const refreshGate = new Promise<Response>((resolve) => {
      releaseRefresh = resolve;
    });
    let refreshed = false;
    let meCalls = 0;

    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/refresh") {
        return refreshGate.then((response) => {
          refreshed = true;
          return response;
        });
      }
      if (url === "/api/auth/me") {
        meCalls += 1;
        return refreshed
          ? jsonResponse(user)
          : jsonResponse({ detail: "Expired" }, 401);
      }
      return undefined;
    });

    const first = apiFetch("/api/auth/me");
    const second = apiFetch("/api/auth/me");

    await vi.waitFor(() => {
      expect(meCalls).toBe(2);
      expect(
        fetchMock.mock.calls.filter(([u]) => u === "/api/auth/refresh"),
      ).toHaveLength(1);
    });
    // Let both 401 continuations reach refreshSession before it settles.
    await new Promise((resolve) => setTimeout(resolve, 0));
    releaseRefresh(jsonResponse({ detail: "ok" }));

    await expect(Promise.all([first, second])).resolves.toEqual([user, user]);
    expect(
      fetchMock.mock.calls.filter(([u]) => u === "/api/auth/refresh"),
    ).toHaveLength(1);
    expect(meCalls).toBe(4);
  });

  it("does not refresh for auth endpoints", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/login") {
        return jsonResponse({ detail: "Invalid username or password." }, 401);
      }
      if (url === "/api/auth/logout") {
        return noContentResponse();
      }
      return undefined;
    });

    await expect(
      apiFetch("/api/auth/login", { method: "POST", body: "{}" }),
    ).rejects.toMatchObject({
      status: 401,
      data: { detail: "Invalid username or password." },
    });
    await expect(
      apiFetch("/api/auth/logout", { method: "POST" }),
    ).resolves.toBeNull();

    expect(fetchMock.mock.calls.map(([u]) => u)).toEqual([
      "/api/auth/login",
      "/api/auth/logout",
    ]);
  });

  it("does not resurrect a session when logout starts mid-refresh", async () => {
    let releaseRefresh!: (response: Response) => void;
    const refreshGate = new Promise<Response>((resolve) => {
      releaseRefresh = resolve;
    });
    const urls: string[] = [];

    mockFetch((url) => {
      urls.push(url);
      if (url === "/api/auth/refresh") {
        return refreshGate;
      }
      if (url === "/api/auth/logout") {
        return noContentResponse();
      }
      if (url === "/api/auth/me") {
        return jsonResponse({ detail: "Expired" }, 401);
      }
      return undefined;
    });

    const pending = apiFetch("/api/auth/me");
    await vi.waitFor(() => {
      expect(urls).toContain("/api/auth/refresh");
    });

    beginLogout();
    releaseRefresh(jsonResponse({ detail: "ok" }));

    await expect(pending).rejects.toBeInstanceOf(ApiError);
    await vi.waitFor(() => {
      expect(urls).toContain("/api/auth/logout");
    });
    expect(urls.filter((url) => url === "/api/auth/me")).toHaveLength(1);
  });

  it("sends Content-Type: application/json only when a body exists", async () => {
    const fetchMock = mockFetch(() => jsonResponse({ ok: true }));

    await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "alice", password: "secret" }),
    });
    await apiFetch("/api/auth/me");

    const withBody = fetchMock.mock.calls[0][1]?.headers as Headers;
    const withoutBody = fetchMock.mock.calls[1][1]?.headers as Headers;
    expect(withBody.get("Content-Type")).toBe("application/json");
    expect(withoutBody.get("Content-Type")).toBeNull();
  });

  it("leaves Content-Type unset for FormData bodies", async () => {
    const fetchMock = mockFetch(() => jsonResponse({ ok: true }));
    const form = new FormData();
    form.append("name", "Mug");

    await apiFetch("/api/products", { method: "POST", body: form });
    await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "alice", password: "secret" }),
    });

    const withFormData = fetchMock.mock.calls[0][1]?.headers as Headers;
    const withJson = fetchMock.mock.calls[1][1]?.headers as Headers;
    expect(withFormData.get("Content-Type")).toBeNull();
    expect(withJson.get("Content-Type")).toBe("application/json");
  });

  it("exposes status and parsed data on ApiError", async () => {
    mockFetch(() =>
      jsonResponse({ username: ["A user with that username already exists."] }, 400),
    );

    await expect(
      apiFetch("/api/auth/register", { method: "POST", body: "{}" }),
    ).rejects.toMatchObject({
      status: 400,
      data: { username: ["A user with that username already exists."] },
    });
  });

  it("rejects paths that are not same-origin /api paths", async () => {
    mockFetch(() => undefined);
    await expect(apiFetch("https://example.com/api/auth/me")).rejects.toThrow(
      /same-origin/,
    );
  });

  it("refreshSession resolves false when the refresh request fails", async () => {
    mockFetch(() => jsonResponse({ detail: "Refresh token missing." }, 401));
    await expect(refreshSession()).resolves.toBe(false);
  });
});
