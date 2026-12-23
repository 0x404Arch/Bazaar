import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductsView } from "@/features/products/components/products-view";

export const metadata: Metadata = {
  title: "Products · Bazaar",
};

export default function ProductsPage() {
  return (
    <main className="mx-auto flex-1 w-full max-w-7xl px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading products…</p>
        }
      >
        <ProductsView />
      </Suspense>
    </main>
  );
}
