// // Same-origin API fetch wrapper; Next.js forwards requests to Django, with auth handled via httpOnly cookies.
// Auth tokens live only in httpOnly cookies, so nothing here touches storage or headers.

import { API_PREFIX, API_URLS } from "./api-urls";

export type Paginated<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};

const AUTH_PATHS = new Set<string>([
  API_URLS.auth.login,
  API_URLS.auth.register,
  API_URLS.auth.refresh,
  API_URLS.auth.logout,
]);

export class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(status: number, data: unknown) {
    super(messageFor(status, data));
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

function messageFor(status: number, data: unknown): string {
  if (typeof data === "object" && data !== null && "detail" in data) {
    const detail = (data as { detail?: unknown }).detail;
    if (typeof detail === "string") {
      return detail;
    }
  }
  return `Request failed with status ${status}`;
}

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return null;
  }
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function request(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  // FormData must keep the browser-generated multipart boundary, so leave its
  // Content-Type unset. JSON bodies still need the header.
  if (
    init.body !== undefined &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(path, { credentials: "same-origin", ...init, headers });
}

let refreshPromise: Promise<boolean> | null = null;
let logoutEpoch = 0;

async function performRefresh(): Promise<boolean> {
  try {
    const response = await request(API_URLS.auth.refresh, { method: "POST" });
    return response.ok;
  } catch {
    return false;
  }
}

/** Refreshes the access token cookie. Concurrent callers share one request. */
export function refreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

/**
 * Prevents token refresh requests from retrying after logout starts.
 */
export function beginLogout(): void {
  logoutEpoch += 1;
}

/**
 * Fetches a same-origin /api path and returns its parsed JSON body.
 * A 401 on a non-auth endpoint triggers one token refresh and one retry.
 */
export async function apiFetch<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  if (!path.startsWith(`${API_PREFIX}/`)) {
    throw new Error(
      `apiFetch expects a same-origin /api path, received ${path}`,
    );
  }

  const epoch = logoutEpoch;
  let response = await request(path, init);

  if (response.status === 401 && !AUTH_PATHS.has(path)) {
    const refreshed = await refreshSession();
    if (logoutEpoch !== epoch) {
      // Logged out mid-refresh: drop the new cookies instead of retrying.
      void request(API_URLS.auth.logout, { method: "POST" });
      throw new ApiError(401, null);
    }
    if (refreshed) {
      response = await request(path, init);
    }
  }

  if (!response.ok) {
    throw new ApiError(response.status, await readBody(response));
  }

  return (await readBody(response)) as T;
}
