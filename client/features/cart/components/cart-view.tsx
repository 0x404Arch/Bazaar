"use client";

import {
  ArrowRight,
  Heart,
  ImageIcon,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Truck,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/shared/components/ui/button";
import { useCartCount, useCartItems, useCartStore, useCartSubtotal } from "@/features/cart/store";
import type { CartItem } from "@/features/cart/types";
import { formatPrice } from "@/shared/lib/format";
import { deliveryFeeFor, meetsFreeDelivery } from "@/features/orders/utils";
import { useDeliverySettings } from "@/features/orders/hooks";
import { useHydrated } from "@/shared/hooks/use-hydrated";
import { cn } from "@/shared/lib/utils";

function lineTotal(item: CartItem): number {
  return Number(item.price) * item.quantity;
}

function CartSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <h1 className="sr-only">Your cart</h1>
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-64 animate-pulse rounded-2xl bg-muted" />
        <div className="h-64 animate-pulse rounded-2xl bg-muted" />
      </div>
      <span role="status" className="sr-only">
        Loading your cart…
      </span>
    </div>
  );
}

function EmptyCart() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl bg-card px-4 py-14 text-center ring-1 ring-foreground/10">
      <span className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
        <ShoppingCart className="size-7" aria-hidden="true" />
      </span>
      <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
        Your cart is empty
      </h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Add products from local sellers and they will show up here.
      </p>
      <Button asChild className="mt-2 rounded-full px-5">
        <Link href="/products">Browse products</Link>
      </Button>
    </div>
  );
}

function CartRow({ item }: { item: CartItem }) {
  const setQuantity = useCartStore((state) => state.setQuantity);
  const removeItem = useCartStore((state) => state.removeItem);

  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
      <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
        <div className="relative size-20 shrink-0 overflow-hidden rounded-2xl bg-muted sm:size-24">
          {item.imageUrl ? (
            <Image
              src={item.imageUrl}
              alt=""
              fill
              sizes="96px"
              className="object-cover"
            />
          ) : (
            <span className="flex size-full items-center justify-center text-muted-foreground">
              <ImageIcon className="size-8" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="min-w-0">
          <h2 className="break-words text-base font-semibold leading-snug">
            <Link
              href={`/products/${item.productId}`}
              className="outline-none hover:text-primary focus-visible:underline"
            >
              {item.name}
            </Link>
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            by {item.sellerUsername}
          </p>
          <p className="mt-1 text-sm font-bold">{formatPrice(item.price)}</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 sm:justify-end sm:gap-4">
        <div className="flex items-center rounded-full border border-input">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="rounded-full"
            aria-label={`Decrease quantity for ${item.name}`}
            onClick={() => setQuantity(item.productId, item.quantity - 1)}
          >
            <Minus aria-hidden="true" />
          </Button>
          <span
            aria-live="polite"
            className="min-w-6 text-center text-sm font-semibold"
          >
            {item.quantity}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="rounded-full"
            aria-label={`Increase quantity for ${item.name}`}
            disabled={item.quantity >= item.stock}
            onClick={() => setQuantity(item.productId, item.quantity + 1)}
          >
            <Plus aria-hidden="true" />
          </Button>
        </div>

        <p className="min-w-16 text-right text-base font-bold">
          {formatPrice(lineTotal(item).toFixed(2))}
        </p>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:text-destructive"
          aria-label={`Remove ${item.name}`}
          onClick={() => removeItem(item.productId)}
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

export function CartView() {
  const hydrated = useHydrated();
  const items = useCartItems();
  const count = useCartCount();
  const subtotal = useCartSubtotal();
  const settings = useDeliverySettings({
    enabled: hydrated && items.length > 0,
  });

  if (!hydrated) {
    return <CartSkeleton />;
  }

  if (items.length === 0) {
    return <EmptyCart />;
  }

  if (settings.isError) {
    return (
      <div className="rounded-3xl bg-card p-8 text-center ring-1 ring-foreground/10">
        <h1 className="text-xl font-semibold">
          Could not load delivery settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Check your connection and try again.
        </p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => settings.refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }

  if (!settings.data) {
    return <CartSkeleton />;
  }

  const threshold = settings.data.free_delivery_above;
  const deliveryFee = deliveryFeeFor(subtotal, settings.data);
  const total = subtotal + deliveryFee;
  const freeDeliveryPromise =
    threshold !== null
      ? `Free delivery on orders at or above ${formatPrice(threshold)}`
      : Number(settings.data.delivery_fee) === 0
        ? "Free delivery on every order"
        : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight sm:text-3xl">
          <ShoppingCart
            className="size-6 text-primary sm:size-7"
            aria-hidden="true"
          />
          Your Cart{" "}
          <span className="text-sm font-normal text-muted-foreground sm:text-base">
            ({count} {count === 1 ? "item" : "items"})
          </span>
        </h1>
        <Link
          href="/products"
          className="flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          Continue Shopping
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section
          aria-label="Cart items"
          className="min-w-0 overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10"
        >
          <ul className="divide-y divide-border">
            {items.map((item) => (
              <CartRow key={item.productId} item={item} />
            ))}
          </ul>
        </section>

        <aside
          aria-labelledby="order-summary-heading"
          className="min-w-0 lg:sticky lg:top-24 lg:self-start"
        >
          <div className="flex flex-col gap-4 rounded-2xl bg-card p-5 ring-1 ring-foreground/10">
            <h2 id="order-summary-heading" className="text-lg font-bold">
              Order Summary
            </h2>

            <dl className="flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="font-semibold">
                  {formatPrice(subtotal.toFixed(2))}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">Delivery Fee</dt>
                <dd
                  className={
                    deliveryFee === 0 ? "font-semibold text-primary" : "font-semibold"
                  }
                >
                  {deliveryFee === 0
                    ? "Free"
                    : formatPrice(deliveryFee.toFixed(2))}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-between gap-4 border-t pt-4">
              <p className="text-base font-bold">Total</p>
              <p className="text-xl font-bold">
                {formatPrice(total.toFixed(2))}
              </p>
            </div>

            <Button
              asChild
              className="h-11 w-full rounded-xl text-base font-semibold shadow-md shadow-primary/25"
            >
              <Link href="/checkout">
                Proceed to Checkout
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>

            <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-4" aria-hidden="true" />
              Secure Checkout · Cash on Delivery
            </p>

            {threshold !== null && meetsFreeDelivery(subtotal, threshold) ? (
              <p className="text-center text-xs text-muted-foreground">
                Delivery is free on orders at or above {formatPrice(threshold)}.
              </p>
            ) : null}
          </div>
        </aside>
      </div>

      <section
        aria-label="Bazaar promises"
        className={cn(
          "grid gap-3 rounded-2xl bg-primary/5 px-5 py-4 ring-1 ring-primary/10",
          freeDeliveryPromise !== null &&
            "sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-primary/15",
        )}
      >
        {freeDeliveryPromise !== null ? (
          <p className="flex items-center justify-center gap-2 text-sm font-medium sm:px-4">
            <Truck
              className="size-5 shrink-0 text-foreground"
              aria-hidden="true"
            />
            {freeDeliveryPromise}
          </p>
        ) : null}
        <p className="flex items-center justify-center gap-2 text-sm font-medium sm:px-4">
          <Heart className="size-5 shrink-0 text-foreground" aria-hidden="true" />
          Support Local Businesses
        </p>
      </section>
    </div>
  );
}
