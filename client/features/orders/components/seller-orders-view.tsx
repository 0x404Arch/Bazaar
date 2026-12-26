"use client";

import { ImageIcon, PackageOpen } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { SellerGate } from "@/features/auth/components/seller-gate";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ApiError } from "@/shared/lib/api";
import { formatPrice } from "@/shared/lib/format";
import { ORDER_STATUS_OPTIONS, formatOrderDate, orderStatusVariant, sellerStatusActionLabel, sellerStatusTransitions, type OrderStatus } from "@/features/orders/utils";
import { useSellerOrders, useUpdateSellerOrderStatus } from "@/features/orders/hooks";
import type { SellerOrder } from "@/features/orders/types";

function statusErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return "Could not update the order status. Please try again.";
}

function OrderThumbnail({ item }: { item: SellerOrder["items"][number] }) {
  return (
    <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-muted">
      {item.image_url ? (
        <Image
          src={item.image_url}
          alt=""
          fill
          sizes="48px"
          className="object-cover"
        />
      ) : (
        <span className="flex h-full items-center justify-center text-muted-foreground">
          <ImageIcon className="size-5" aria-hidden="true" />
        </span>
      )}
    </div>
  );
}

function OrdersSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          className="h-48 animate-pulse rounded-2xl bg-muted"
        />
      ))}
      <span role="status" className="sr-only">
        Loading orders…
      </span>
    </div>
  );
}

function SellerOrdersContent() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const orders = useSellerOrders({ page, status });
  const update = useUpdateSellerOrderStatus();
  const [pending, setPending] = useState<{
    orderId: number;
    status: OrderStatus;
  } | null>(null);
  const [actionError, setActionError] = useState<{
    orderId: number;
    message: string;
  } | null>(null);

  const handleStatusChange = (order: SellerOrder, next: OrderStatus) => {
    if (update.isPending) {
      return;
    }
    setActionError(null);
    setPending({ orderId: order.id, status: next });
    update.mutate(
      { orderId: order.id, status: next },
      {
        onError: (error) =>
          setActionError({
            orderId: order.id,
            message: statusErrorMessage(error),
          }),
        onSettled: () => setPending(null),
      },
    );
  };

  if (orders.isPending) {
    return (
      <div className="flex flex-col gap-4">
        <OrdersSkeleton />
      </div>
    );
  }

  if (orders.isError) {
    if (orders.error instanceof ApiError && orders.error.status === 404) {
      return (
        <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
          <p className="font-medium">No orders on this page</p>
          <p className="mt-1 text-sm text-muted-foreground">
            That page doesn’t exist.
          </p>
          {page > 1 ? (
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => setPage(1)}
            >
              Back to page 1
            </Button>
          ) : null}
        </div>
      );
    }
    return (
      <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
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
      </div>
    );
  }

  const results = orders.data.results;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter by status"
          className="flex flex-wrap gap-2"
        >
          <Button
            variant={status === "" ? "default" : "outline"}
            size="sm"
            aria-pressed={status === ""}
            onClick={() => {
              setStatus("");
              setPage(1);
            }}
          >
            All
          </Button>
          {ORDER_STATUS_OPTIONS.map((option) => (
            <Button
              key={option.value}
              variant={status === option.value ? "default" : "outline"}
              size="sm"
              aria-pressed={status === option.value}
              onClick={() => {
                setStatus(option.value);
                setPage(1);
              }}
            >
              {option.label}
            </Button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          {orders.data.count} {orders.data.count === 1 ? "order" : "orders"}
        </p>
      </div>

      {results.length === 0 ? (
        page > 1 ? (
          <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
            <p className="font-medium">No orders on this page</p>
            <p className="mt-1 text-sm text-muted-foreground">
              There may have been changes to your orders.
            </p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => setPage(1)}
            >
              Back to page 1
            </Button>
          </div>
        ) : status ? (
          <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
            <p className="font-medium">No orders with this status</p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => {
                setStatus("");
                setPage(1);
              }}
            >
              Show all orders
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-card px-4 py-14 text-center ring-1 ring-foreground/10">
            <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
              <PackageOpen className="size-7" aria-hidden="true" />
            </span>
            <p className="text-xl font-bold tracking-tight">No orders yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              When buyers order your products, they will show up here.
            </p>
          </div>
        )
      ) : (
        <>
          <ul className="flex flex-col gap-4">
            {results.map((order) => {
              const transitions = sellerStatusTransitions(order.status);
              const itemCount = order.items.reduce(
                (count, item) => count + item.quantity,
                0,
              );
              const headingId = `seller-order-${order.id}-heading`;
              const busy = pending?.orderId === order.id;
              return (
                <li key={order.id}>
                  <article
                    aria-labelledby={headingId}
                    aria-busy={busy || undefined}
                    className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2
                          id={headingId}
                          className="text-base font-semibold leading-snug"
                        >
                          Order #{order.id}
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {formatOrderDate(order.created_at)} · {itemCount}{" "}
                          {itemCount === 1 ? "item" : "items"}
                        </p>
                      </div>
                      <Badge variant={orderStatusVariant(order.status)}>
                        {order.status_display}
                      </Badge>
                    </div>

                    <ul className="mt-4 divide-y divide-border border-y">
                      {order.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center gap-3 py-3"
                        >
                          <OrderThumbnail item={item} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">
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
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              Qty {item.quantity} × {formatPrice(item.price)}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <p className="text-sm font-semibold">
                              {formatPrice(item.line_total)}
                            </p>
                            <Badge variant={orderStatusVariant(item.status)}>
                              {item.status_display}
                            </Badge>
                          </div>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Ship to
                        </p>
                        <address className="mt-1 flex flex-col gap-0.5 break-words text-sm not-italic">
                          <span className="font-semibold">
                            {order.shipping_name}
                          </span>
                          <span className="text-muted-foreground">
                            {order.shipping_phone}
                          </span>
                          <span className="whitespace-pre-line text-muted-foreground">
                            {order.shipping_address}
                          </span>
                        </address>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Your items total
                        </p>
                        <p className="mt-1 text-base font-bold">
                          {formatPrice(order.item_total)}
                        </p>
                      </div>
                    </div>

                    {actionError?.orderId === order.id ? (
                      <p
                        role="alert"
                        className="mt-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
                      >
                        {actionError.message}
                      </p>
                    ) : null}

                    {transitions.length > 0 ? (
                      <div
                        role="group"
                        aria-label={`Update order ${order.id} status`}
                        className="mt-4 flex flex-wrap gap-2 border-t pt-4"
                      >
                        {transitions.map((next) => {
                          const active = busy && pending?.status === next;
                          return (
                            <Button
                              key={next}
                              size="sm"
                              variant={
                                next === "cancelled" ? "destructive" : "default"
                              }
                              disabled={busy}
                              onClick={() => handleStatusChange(order, next)}
                            >
                              {active
                                ? "Updating…"
                                : sellerStatusActionLabel(order.status, next)}
                            </Button>
                          );
                        })}
                      </div>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ul>

          {orders.data.previous || orders.data.next || page > 1 ? (
            <nav
              aria-label="Pagination"
              className="flex items-center justify-center gap-3 pt-2"
            >
              <Button
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {page}
              </span>
              <Button
                variant="outline"
                disabled={!orders.data.next}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}

export function SellerOrdersView() {
  return (
    <SellerGate requires="manage_orders">
      <SellerOrdersContent />
    </SellerGate>
  );
}
