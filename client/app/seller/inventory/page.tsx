import type { Metadata } from "next";
import { SellerInventoryView } from "@/features/inventory/components/seller-inventory-view";

export const metadata: Metadata = {
  title: "Inventory · Bazaar",
};

export default function SellerInventoryPage() {
  return (
    <main className="mx-auto flex-1 w-full max-w-6xl px-4 py-8 sm:px-6">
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
