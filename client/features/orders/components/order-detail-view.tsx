"use client";

import { CircleCheck, ImageIcon, PackageOpen } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ApiError } from "@/shared/lib/api";
import { useMe } from "@/features/auth/hooks";
import { formatPrice } from "@/shared/lib/format";
import { formatOrderDate, orderStatusVariant } from "@/features/orders/utils";
import { useOrder } from "@/features/orders/hooks";
import { useHydrated } from "@/shared/hooks/use-hydrated";

export function OrderDetailSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <h1 className="sr-only">Loading order</h1>
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-64 animate-pulse rounded-2xl bg-muted" />
        <div className="flex flex-col gap-4">
          <div className="h-44 animate-pulse rounded-2xl bg-muted" />
          <div className="h-36 animate-pulse rounded-2xl bg-muted" />
        </div>
      </div>
      <span role="status" className="sr-only">
        Loading order…
      </span>
    </div>
  );
}

export function OrderDetail() {
  const params = useParams<{ id: string }>();
  return <OrderDetailFor key={params.id} id={params.id} />;
}

function OrderDetailFor({ id }: { id: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const hydrated = useHydrated();
  const me = useMe();
  const order = useOrder(id);
  const placed = searchParams.get("placed") === "1";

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
    return <OrderDetailSkeleton />;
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

  if (!hydrated || order.isPending) {
    return <OrderDetailSkeleton />;
  }

  if (order.isError) {
    const notFound = order.error instanceof ApiError && order.error.status === 404;
    return (
      <div className="rounded-3xl bg-card p-8 text-center ring-1 ring-foreground/10">
        <h1 className="text-xl font-semibold">
          {notFound ? "Order not found" : "Could not load this order"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {notFound
            ? "We couldn’t find that order."
            : "Check your connection and try again."}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline">
            <Link href="/orders">Back to orders</Link>
          </Button>
          {notFound ? null : (
            <Button onClick={() => order.refetch()}>Try again</Button>
          )}
        </div>
      </div>
    );
  }

  const data = order.data;
  if (!data) {
    return null;
  }

  const itemCount = data.items.reduce((count, item) => count + item.quantity, 0);
  const deliveryFree = Number(data.delivery_fee) === 0;

  return (
    <div className="flex flex-col gap-6">
      {placed ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl bg-emerald-600/10 p-4 text-emerald-700 ring-1 ring-emerald-600/20 dark:text-emerald-400"
        >
          <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Order placed successfully</p>
            <p className="text-sm">
              Pay {formatPrice(data.total)} in cash when your order arrives.
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Order #{data.id}
          </h1>
          <Badge variant={orderStatusVariant(data.status)}>
            {data.status_display}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Placed {formatOrderDate(data.created_at)}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section
          aria-labelledby="order-items-heading"
          className="min-w-0 self-start overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10"
        >
          <div className="flex items-center justify-between gap-3 border-b p-5">
            <h2 id="order-items-heading" className="text-lg font-bold">
              Items
            </h2>
            <span className="text-sm text-muted-foreground">
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </span>
          </div>
          <ul className="divide-y divide-border">
            {data.items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 p-4 sm:p-5">
                <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted">
                  {item.image_url ? (
                    <Image
                      src={item.image_url}
                      alt=""
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center text-muted-foreground">
                      <ImageIcon className="size-6" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold leading-snug">
                    {item.product !== null ? (
                      <Link
                        href={`/products/${item.product}`}
                        className="outline-none hover:text-primary focus-visible:underline"
                      >
                        {item.product_name}
                      </Link>
                    ) : (
                      item.product_name
                    )}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <p className="text-xs text-muted-foreground">
                      Qty {item.quantity} × {formatPrice(item.price)}
                    </p>
                    <Badge variant={orderStatusVariant(item.status)}>
                      {item.status_display}
                    </Badge>
                  </div>
                </div>
                <p className="text-sm font-bold">
                  {formatPrice(item.line_total)}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <aside
          aria-labelledby="order-total-heading"
          className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24 lg:self-start"
        >
          <section
            aria-label="Order totals"
            className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10"
          >
            <h2 id="order-total-heading" className="text-lg font-bold">
              Order Summary
            </h2>
            <dl className="mt-4 flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="font-semibold">{formatPrice(data.subtotal)}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">Delivery Fee</dt>
                <dd
                  className={
                    deliveryFree ? "font-semibold text-primary" : "font-semibold"
                  }
                >
                  {deliveryFree ? "Free" : formatPrice(data.delivery_fee)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-t pt-3">
                <dt className="text-base font-bold">Total</dt>
                <dd className="text-xl font-bold">{formatPrice(data.total)}</dd>
              </div>
            </dl>
          </section>

          <section
            aria-labelledby="shipping-details-heading"
            className="rounded-2xl bg-card p-5 ring-1 ring-foreground/10"
          >
            <h2 id="shipping-details-heading" className="text-lg font-bold">
              Shipping details
            </h2>
            <address className="mt-3 flex flex-col gap-1 break-words text-sm not-italic">
              <span className="font-semibold">{data.shipping_name}</span>
              <span className="text-muted-foreground">
                {data.shipping_phone}
              </span>
              <span className="whitespace-pre-line text-muted-foreground">
                {data.shipping_address}
              </span>
            </address>
          </section>

          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className="rounded-full">
              <Link href="/orders">
                <PackageOpen aria-hidden="true" />
                All orders
              </Link>
            </Button>
            <Button asChild className="rounded-full">
              <Link href="/products">Continue shopping</Link>
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}
