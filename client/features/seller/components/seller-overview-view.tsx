"use client";

import { SellerGate } from "@/features/auth/components/seller-gate";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { formatPrice } from "@/shared/lib/format";
import { useSellerOverview } from "../hooks";

const itemStatuses = [
  { key: "pending", label: "Pending" },
  { key: "confirmed", label: "Confirmed" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
  { key: "cancelled", label: "Cancelled" },
] as const;

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card size="sm" role="group" aria-label={label} className="rounded-2xl">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle asChild>
          <p className="text-2xl font-bold tracking-tight">{value}</p>
        </CardTitle>
      </CardHeader>
    </Card>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="h-24 animate-pulse rounded-2xl bg-muted"
          />
        ))}
      </div>
      <div className="h-32 animate-pulse rounded-2xl bg-muted" />
      <span role="status" className="sr-only">
        Loading your overview…
      </span>
    </div>
  );
}

function OverviewContent() {
  const overview = useSellerOverview();

  if (overview.isPending) {
    return <OverviewSkeleton />;
  }

  if (overview.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2>Could not load your overview</h2>
          </CardTitle>
          <CardDescription>
            Check your connection and try again.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => overview.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const data = overview.data;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Products total" value={data.products.total} />
        <StatCard label="Low stock" value={data.products.low_stock} />
        <StatCard label="Out of stock" value={data.products.out_of_stock} />
        <StatCard label="Orders" value={data.orders.total} />
        <StatCard
          label="Delivered revenue"
          value={formatPrice(data.delivered_revenue)}
        />
      </div>

      <Card role="group" aria-label="Items by status" className="rounded-2xl">
        <CardHeader>
          <CardTitle asChild>
            <h2>Items by status</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {itemStatuses.map((status) => (
              <div key={status.key}>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {status.label}
                </dt>
                <dd className="mt-1 text-lg font-semibold">
                  {data.items[status.key]}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

export function SellerOverviewView() {
  return (
    <SellerGate>
      <OverviewContent />
    </SellerGate>
  );
}
