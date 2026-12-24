import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductsView } from "@/features/products/components/products-view";

export const metadata: Metadata = {
  title: "Products · Bazaar",
};

export default function ProductsPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
      <Suspense
        fallback={
          <p role="status" className="text-sm text-muted-foreground">
            Loading products…
          </p>
        }
      >
        <ProductsView />
      </Suspense>
    </main>
  );
}
