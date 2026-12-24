import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderDetail, OrderDetailSkeleton } from "@/features/orders/components/order-detail-view";

export const metadata: Metadata = {
  title: "Order · Bazaar",
};

export default function OrderPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6"
    >
      <Suspense fallback={<OrderDetailSkeleton />}>
        <OrderDetail />
      </Suspense>
    </main>
  );
}
