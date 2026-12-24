import type { Metadata } from "next";
import { Suspense } from "react";
import { OrdersView } from "@/features/orders/components/orders-view";

export const metadata: Metadata = {
  title: "Orders · Bazaar",
};

export default function OrdersPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
      <Suspense
        fallback={
          <p role="status" className="text-sm text-muted-foreground">
            Loading orders…
          </p>
        }
      >
        <OrdersView />
      </Suspense>
    </main>
  );
}
