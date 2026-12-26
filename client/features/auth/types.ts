export type StaffPermission = "manage_products" | "manage_orders";

export type User = {
  id: number;
  username: string;
  email: string;
  is_seller: boolean;
  is_staff: boolean;
  staff_permissions: StaffPermission[];
};

export type Credentials = {
  username: string;
  password: string;
};

export type Registration = Credentials & {
  email: string;
};
