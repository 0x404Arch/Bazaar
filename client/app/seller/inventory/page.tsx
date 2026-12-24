import type { Metadata } from "next";
import { SellerInventoryView } from "@/features/inventory/components/seller-inventory-view";

export const metadata: Metadata = {
  title: "Inventory · Bazaar",
};

export default function SellerInventoryPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        Inventory
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Check stock levels and update them as items sell.
      </p>
      <div className="mt-6">
        <SellerInventoryView />
      </div>
    </main>
  );
}
