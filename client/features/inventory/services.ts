import { apiFetch } from "@/shared/lib/api";
import { API_URLS } from "@/shared/lib/api-urls";
import type { Product } from "@/features/products/types";

export function updateProductStock(
  id: number,
  stock: number,
): Promise<Product> {
  return apiFetch<Product>(API_URLS.products.stock(id), {
    method: "POST",
    body: JSON.stringify({ stock }),
  });
}
