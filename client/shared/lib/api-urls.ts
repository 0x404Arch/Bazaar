// Central same-origin API endpoint paths. Browser requests go through Next.js's
// /api proxy to Django; keep paths here so a backend route change is one edit.

export const API_PREFIX = "/api";

export const API_URLS = {
  auth: {
    me: `${API_PREFIX}/auth/me`,
    login: `${API_PREFIX}/auth/login`,
    register: `${API_PREFIX}/auth/register`,
    refresh: `${API_PREFIX}/auth/refresh`,
    logout: `${API_PREFIX}/auth/logout`,
  },
  categories: `${API_PREFIX}/categories`,
  products: {
    collection: `${API_PREFIX}/products`,
    mine: `${API_PREFIX}/products/mine`,
    detail: (id: string | number) => `${API_PREFIX}/products/${id}`,
    stock: (id: string | number) => `${API_PREFIX}/products/${id}/stock/`,
  },
  orders: {
    collection: `${API_PREFIX}/orders`,
    detail: (id: string | number) => `${API_PREFIX}/orders/${id}`,
  },
  sellerOrders: {
    collection: `${API_PREFIX}/seller/orders`,
    status: (orderId: string | number) =>
      `${API_PREFIX}/seller/orders/${orderId}/status/`,
  },
  sellerOverview: `${API_PREFIX}/seller/overview`,
  sellerStaff: {
    collection: `${API_PREFIX}/seller/staff`,
    detail: (id: string | number) => `${API_PREFIX}/seller/staff/${id}`,
  },
  deliverySettings: `${API_PREFIX}/delivery-settings`,
} as const;
