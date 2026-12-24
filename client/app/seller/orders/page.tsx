import type { Metadata } from "next";
import { SellerOrdersView } from "@/features/orders/components/seller-orders-view";

export const metadata: Metadata = {
  title: "Seller orders · Bazaar",
};

export default function SellerOrdersPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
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
