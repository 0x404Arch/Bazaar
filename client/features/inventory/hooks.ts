"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { productsKey } from "@/features/products/hooks";
import { updateProductStock } from "./services";

export function useUpdateStock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, stock }: { id: number; stock: number }) =>
      updateProductStock(id, stock),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: productsKey }),
  });
}
