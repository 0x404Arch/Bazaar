"use client";

import { PackageOpen } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ApiError } from "@/shared/lib/api";
import { useMe } from "@/features/auth/hooks";
import { formatPrice } from "@/shared/lib/format";
import { formatOrderDate, orderStatusVariant } from "@/features/orders/utils";
import { useOrders } from "@/features/orders/hooks";
import type { Order } from "@/features/orders/types";

function parsePage(value: string | null): number {
  const page = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

function ordersHref(page: number): string {
  return page > 1 ? `/orders?page=${page}` : "/orders";
}

function itemCount(order: Order): number {
  return order.items.reduce((count, item) => count + item.quantity, 0);
}

function OrdersSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          className="h-32 animate-pulse rounded-2xl bg-muted"
        />
      ))}
      <span role="status" className="sr-only">
        Loading orders…
      </span>
    </div>
  );
}

export function OrdersView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const page = parsePage(searchParams.get("page"));
  const me = useMe();
  const orders = useOrders(page);

  // UX only; Django still rejects unauthenticated requests.
  const checkedInitialSession = useRef(false);
  useEffect(() => {
    if (me.isPending || checkedInitialSession.current) return;
    checkedInitialSession.current = true;
    if (me.data === null) {
      router.replace("/login");
    }
  }, [me.isPending, me.data, router]);

  if (me.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="sr-only">Loading orders</h1>
        <div className="h-8 w-40 animate-pulse rounded bg-muted" />
        <OrdersSkeleton />
      </div>
    );
  }

  if (me.isError) {
    return (
      <div className="rounded-3xl bg-card p-8 text-center ring-1 ring-foreground/10">
        <h1 className="text-xl font-semibold">Could not load your account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Check your connection and try again.
        </p>
        <Button variant="outline" className="mt-4" onClick={() => me.refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  if (!me.data) {
    return null;
  }

  const pageMissing =
    page > 1 &&
    orders.isError &&
    orders.error instanceof ApiError &&
    orders.error.status === 404;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Your Orders
        </h1>
        {orders.data ? (
          <p className="text-sm text-muted-foreground">
            {orders.data.count}{" "}
            {orders.data.count === 1 ? "order" : "orders"}
          </p>
        ) : null}
      </div>

      {orders.isPending ? (
        <OrdersSkeleton />
      ) : orders.isError ? (
        <div className="rounded-2xl bg-card p-8 text-center ring-1 ring-foreground/10">
          {pageMissing ? (
            <>
              <p className="font-medium">No orders on this page</p>
              <p className="mt-1 text-sm text-muted-foreground">
                That page doesn’t exist.
              </p>
              <Button asChild variant="outline" className="mt-4">
                <Link href={ordersHref(1)}>Back to page 1</Link>
              </Button>
            </>
          ) : (
            <>
              <p className="font-medium">Could not load your orders</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Check your connection and try again.
              </p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => orders.refetch()}
              >
                Try again
              </Button>
            </>
          )}
        </div>
      ) : orders.data.results.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-3xl bg-card px-4 py-14 text-center ring-1 ring-foreground/10">
          <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <PackageOpen className="size-7" aria-hidden="true" />
          </span>
          <p className="text-xl font-bold tracking-tight">No orders yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            When you place an order, it will show up here.
          </p>
          <Button asChild className="mt-2 rounded-full px-5">
            <Link href="/products">Browse products</Link>
          </Button>
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-4">
            {orders.data.results.map((order) => {
              const count = itemCount(order);
              return (
                <li key={order.id}>
                  <article className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-base font-semibold leading-snug">
                          <Link
                            href={`/orders/${order.id}`}
                            className="outline-none hover:text-primary focus-visible:underline"
                          >
                            Order #{order.id}
                          </Link>
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {formatOrderDate(order.created_at)} · {count}{" "}
                          {count === 1 ? "item" : "items"}
                        </p>
                      </div>
                      <Badge variant={orderStatusVariant(order.status)}>
                        {order.status_display}
                      </Badge>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                      <p className="text-base font-bold">
                        {formatPrice(order.total)}
                      </p>
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="rounded-full"
                      >
                        <Link href={`/orders/${order.id}`}>View order</Link>
                      </Button>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>

          {orders.data.previous || orders.data.next ? (
            <nav
              aria-label="Pagination"
              className="flex items-center justify-center gap-3 pt-2"
            >
              {orders.data.previous ? (
                <Button asChild variant="outline">
                  <Link href={ordersHref(page - 1)}>Previous</Link>
                </Button>
              ) : (
                <Button variant="outline" disabled>
                  Previous
                </Button>
              )}
              <span className="text-sm text-muted-foreground">
                Page {page}
              </span>
              {orders.data.next ? (
                <Button asChild variant="outline">
                  <Link href={ordersHref(page + 1)}>Next</Link>
                </Button>
              ) : (
                <Button variant="outline" disabled>
                  Next
                </Button>
              )}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
