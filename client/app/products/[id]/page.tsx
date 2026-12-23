import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductDetail, ProductDetailSkeleton } from "@/features/products/components/product-detail";

export const metadata: Metadata = {
  title: "Product · Bazaar",
};

export default function ProductPage() {
  return (
    <main className="mx-auto flex-1 w-full max-w-6xl px-4 py-8 sm:px-6">
      <Suspense fallback={<ProductDetailSkeleton />}>
        <ProductDetail />
      </Suspense>
    </main>
  );
}
