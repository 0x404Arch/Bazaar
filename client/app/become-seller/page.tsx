import type { Metadata } from "next";
import { BecomeSellerView } from "@/features/auth/components/become-seller-view";

export const metadata: Metadata = {
  title: "Become a Seller · Bazaar",
};

export default function BecomeSellerPage() {
  return (
    <main className="mx-auto flex-1 w-full max-w-3xl px-4 py-10 sm:px-6">
      <BecomeSellerView />
    </main>
  );
}
