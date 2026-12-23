import type { Metadata } from "next";
import { SellerOrdersView } from "@/features/orders/components/seller-orders-view";

export const metadata: Metadata = {
  title: "Seller orders · Bazaar",
};

export default function SellerOrdersPage() {
  return (
    <main className="mx-auto flex-1 w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        Orders
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Update the status of orders for your products.
      </p>
      <div className="mt-6">
        <SellerOrdersView />
      </div>
    </main>
  );
}
