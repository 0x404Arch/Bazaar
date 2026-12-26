import type { Metadata } from "next";
import { SellerStaffView } from "@/features/seller/components/seller-staff-view";

export const metadata: Metadata = {
  title: "My Staff · Bazaar",
};

export default function SellerStaffPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">My Staff</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Add staff and choose what they can manage in your shop.
      </p>
      <div className="mt-6">
        <SellerStaffView />
      </div>
    </main>
  );
}
