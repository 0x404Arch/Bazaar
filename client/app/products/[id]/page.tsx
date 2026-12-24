import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductDetail, ProductDetailSkeleton } from "@/features/products/components/product-detail";

export const metadata: Metadata = {
  title: "Product · Bazaar",
};

export default function ProductPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
      <Suspense fallback={<ProductDetailSkeleton />}>
        <ProductDetail />
      </Suspense>
    </main>
  );
}
