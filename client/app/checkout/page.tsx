import type { Metadata } from "next";
import { CheckoutView } from "@/features/orders/components/checkout-view";

export const metadata: Metadata = {
  title: "Checkout · Bazaar",
};

export default function CheckoutPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
      <CheckoutView />
    </main>
  );
}
