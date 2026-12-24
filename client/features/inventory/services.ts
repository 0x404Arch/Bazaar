import { apiFetch } from "@/shared/lib/api";
import type { Product } from "@/features/products/types";

export function updateProductStock(
  id: number,
  stock: number,
): Promise<Product> {
  return apiFetch<Product>(`/api/products/${id}/stock/`, {
    method: "POST",
    body: JSON.stringify({ stock }),
  });
}
