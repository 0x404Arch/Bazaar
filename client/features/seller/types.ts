import type { StaffPermission } from "@/features/auth/types";

export type { StaffPermission };

export type SellerOverview = {
  products: {
    total: number;
    low_stock: number;
    out_of_stock: number;
  };
  orders: {
    total: number;
  };
  items: {
    pending: number;
    confirmed: number;
    shipped: number;
    delivered: number;
    cancelled: number;
  };
  delivered_revenue: string;
};

export type VendorStaff = {
  id: number;
  username: string;
  permissions: StaffPermission[];
  created_at: string;
};

export type VendorStaffInput = {
  username: string;
  permissions: StaffPermission[];
};
