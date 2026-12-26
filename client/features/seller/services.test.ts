import { afterEach, describe, expect, it, vi } from "vitest";
import type { Paginated } from "@/shared/lib/api";
import { fetchVendorStaff } from "./services";
import type { VendorStaff } from "./types";
import { jsonResponse, mockFetch } from "@/test/utils";

const staff: VendorStaff[] = [
  {
    id: 1,
    username: "Asha",
    permissions: ["manage_products"],
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: 2,
    username: "Ravi",
    permissions: ["manage_orders"],
    created_at: "2026-01-02T00:00:00Z",
  },
];

function page<T>(results: T[], extra: Partial<Paginated<T>> = {}): Paginated<T> {
  return { count: results.length, next: null, previous: null, results, ...extra };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("seller API functions", () => {
  it("fetchVendorStaff follows pagination until next is null", async () => {
    const extra: VendorStaff = {
      id: 3,
      username: "Meera",
      permissions: ["manage_products", "manage_orders"],
      created_at: "2026-01-03T00:00:00Z",
    };
    const fetchMock = mockFetch((url) => {
      if (url === "/api/seller/staff") {
        return jsonResponse(page(staff, { next: "next-url" }));
      }
      if (url === "/api/seller/staff?page=2") {
        return jsonResponse(page([extra]));
      }
      return undefined;
    });

    await expect(fetchVendorStaff()).resolves.toEqual([...staff, extra]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/seller/staff",
      "/api/seller/staff?page=2",
    ]);
  });
});
