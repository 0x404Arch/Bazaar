import type { Metadata } from "next";
import { SellerOverviewView } from "@/features/seller/components/seller-overview-view";

export const metadata: Metadata = {
  title: "Overall · Bazaar",
};

export default function SellerOverviewPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Overall</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        See how your shop is performing at a glance.
      </p>
      <div className="mt-6">
        <SellerOverviewView />
      </div>
    </main>
  );
}
