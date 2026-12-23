export type Category = {
  id: number;
  name: string;
  slug: string;
  product_count: number;
};

export type Product = {
  id: number;
  name: string;
  description: string;
  price: string;
  stock: number;
  is_low_stock: boolean;
  category: number;
  category_name: string;
  category_slug: string;
  seller: number;
  seller_username: string;
  image_url: string | null;
  created_at: string;
  updated_at: string;
};

export type ProductFilters = {
  /** Comma-separated category slugs. */
  category?: string;
  search?: string;
  minPrice?: string | number;
  maxPrice?: string | number;
  inStock?: boolean;
  seller?: string;
  ordering?: string;
  page?: number;
};

/** Form values for creating or editing a product. Stock is only sent on create. */
export type ProductInput = {
  name: string;
  description: string;
  price: string;
  stock?: string;
  category: string;
  image?: File | null;
};

export type MyProductsQuery = {
  page?: number;
  ordering?: string;
  lowStock?: boolean;
};
