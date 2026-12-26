import { describe, expect, it } from "vitest";
import { API_PREFIX, API_URLS } from "@/shared/lib/api-urls";

describe("API_URLS", () => {
  describe("static endpoint paths", () => {
    it("uses /api as the prefix", () => {
      expect(API_PREFIX).toBe("/api");
    });

    it("builds auth endpoint paths", () => {
      expect(API_URLS.auth.me).toBe("/api/auth/me");
      expect(API_URLS.auth.login).toBe("/api/auth/login");
      expect(API_URLS.auth.register).toBe("/api/auth/register");
      expect(API_URLS.auth.refresh).toBe("/api/auth/refresh");
      expect(API_URLS.auth.logout).toBe("/api/auth/logout");
    });

    it("builds collection endpoint paths", () => {
      expect(API_URLS.categories).toBe("/api/categories");
      expect(API_URLS.products.collection).toBe("/api/products");
      expect(API_URLS.products.mine).toBe("/api/products/mine");
      expect(API_URLS.orders.collection).toBe("/api/orders");
      expect(API_URLS.sellerOrders.collection).toBe("/api/seller/orders");
      expect(API_URLS.sellerOverview).toBe("/api/seller/overview");
      expect(API_URLS.sellerStaff.collection).toBe("/api/seller/staff");
      expect(API_URLS.deliverySettings).toBe("/api/delivery-settings");
    });
  });

  describe("endpoint path builders", () => {
    it("builds product detail paths for numeric and string ids", () => {
      expect(API_URLS.products.detail(42)).toBe("/api/products/42");
      expect(API_URLS.products.detail("abc")).toBe("/api/products/abc");
    });

    it("builds product stock paths for numeric and string ids", () => {
      expect(API_URLS.products.stock(42)).toBe("/api/products/42/stock/");
      expect(API_URLS.products.stock("abc")).toBe("/api/products/abc/stock/");
    });

    it("builds order detail paths for numeric and string ids", () => {
      expect(API_URLS.orders.detail(7)).toBe("/api/orders/7");
      expect(API_URLS.orders.detail("abc")).toBe("/api/orders/abc");
    });

    it("builds seller order status paths for numeric and string ids", () => {
      expect(API_URLS.sellerOrders.status(9)).toBe(
        "/api/seller/orders/9/status/",
      );
      expect(API_URLS.sellerOrders.status("abc")).toBe(
        "/api/seller/orders/abc/status/",
      );
    });

    it("builds seller staff detail paths for numeric and string ids", () => {
      expect(API_URLS.sellerStaff.detail(4)).toBe("/api/seller/staff/4");
      expect(API_URLS.sellerStaff.detail("abc")).toBe(
        "/api/seller/staff/abc",
      );
    });
  });

  it("generates only /api/ paths", () => {
    const generated = [
      API_URLS.auth.me,
      API_URLS.auth.login,
      API_URLS.auth.register,
      API_URLS.auth.refresh,
      API_URLS.auth.logout,
      API_URLS.categories,
      API_URLS.products.collection,
      API_URLS.products.mine,
      API_URLS.products.detail(42),
      API_URLS.products.detail("abc"),
      API_URLS.products.stock(42),
      API_URLS.products.stock("abc"),
      API_URLS.orders.collection,
      API_URLS.orders.detail(7),
      API_URLS.orders.detail("abc"),
      API_URLS.sellerOrders.collection,
      API_URLS.sellerOrders.status(9),
      API_URLS.sellerOrders.status("abc"),
      API_URLS.sellerOverview,
      API_URLS.sellerStaff.collection,
      API_URLS.sellerStaff.detail(4),
      API_URLS.sellerStaff.detail("abc"),
      API_URLS.deliverySettings,
    ];

    for (const url of generated) {
      expect(url.startsWith(`${API_PREFIX}/`)).toBe(true);
    }
  });
});
