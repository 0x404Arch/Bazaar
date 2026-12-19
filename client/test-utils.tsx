import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderOptions } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { vi } from "vitest";

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
    },
  });
}

export function renderWithClient(
  ui: ReactElement,
  options: { queryClient?: QueryClient } & Omit<RenderOptions, "wrapper"> = {},
) {
  const { queryClient = createTestQueryClient(), ...renderOptions } = options;

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }

  return { queryClient, ...render(ui, { wrapper: Wrapper, ...renderOptions }) };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function noContentResponse(): Response {
  return new Response(null, { status: 204 });
}

export type FetchHandler = (
  url: string,
  init?: RequestInit,
) => Response | Promise<Response> | undefined;

/** Stubs global fetch. The handler must return a Response for every requested URL. */
export function mockFetch(handler: FetchHandler) {
  const fetchMock = vi.fn(
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      const response = handler(url, init);
      if (!response) {
        throw new Error(`Unexpected fetch: ${url}`);
      }
      return Promise.resolve(response);
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** Fetch behaviour for a signed-out visitor (me and refresh both 401). */
export function mockAnonymousSession() {
  return mockFetch((url) => {
    if (url === "/api/auth/me") {
      return jsonResponse(
        { detail: "Authentication credentials were not provided." },
        401,
      );
    }
    if (url === "/api/auth/refresh") {
      return jsonResponse({ detail: "Refresh token missing." }, 401);
    }
    return undefined;
  });
}
