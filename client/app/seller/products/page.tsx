import type { Metadata } from "next";
import { SellerProductsView } from "@/features/products/components/seller-products-view";

export const metadata: Metadata = {
  title: "My products · Bazaar",
};

export default function SellerProductsPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        My products
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Manage what buyers see in the marketplace.
      </p>
      <div className="mt-6">
        <SellerProductsView />
      </div>
    </main>
  );
}
