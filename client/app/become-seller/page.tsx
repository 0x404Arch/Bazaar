import type { Metadata } from "next";
import { BecomeSellerView } from "@/features/auth/components/become-seller-view";

export const metadata: Metadata = {
  title: "Become a Seller · Bazaar",
};

export default function BecomeSellerPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 outline-none sm:px-6"
    >
      <BecomeSellerView />
    </main>
  );
}
