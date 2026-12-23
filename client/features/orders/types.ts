export type OrderItem = {
  id: number;
  /** Null when the seller deleted the product after the order was placed. */
  product: number | null;
  product_name: string;
  image_url: string | null;
  quantity: number;
  price: string;
  line_total: string;
  status: string;
  status_display: string;
};

export type SellerOrder = {
  id: number;
  status: string;
  status_display: string;
  created_at: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  item_total: string;
  items: OrderItem[];
};

export type Order = {
  id: number;
  status: string;
  status_display: string;
  subtotal: string;
  delivery_fee: string;
  total: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  created_at: string;
  items: OrderItem[];
};

/** Body for `POST /api/orders`. */
export type OrderInput = {
  items: { product_id: number; quantity: number }[];
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
};

/** Current server delivery settings. Decimals arrive as strings such as "40.00". */
export type DeliverySettings = {
  delivery_fee: string;
  /** Null when the admin configured no free-delivery threshold. */
  free_delivery_above: string | null;
};

export type SellerOrdersQuery = {
  page?: number;
  status?: string;
};
