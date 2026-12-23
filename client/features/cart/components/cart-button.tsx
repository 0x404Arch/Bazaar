"use client";

import { ShoppingCart } from "lucide-react";
import Link from "next/link";
import { Button } from "@/shared/components/ui/button";
import { useCartCount } from "@/features/cart/store";
import { useHydrated } from "@/shared/hooks/use-hydrated";

export function CartButton() {
  const hydrated = useHydrated();
  const count = useCartCount();
  // The store rehydrates from localStorage on the client, so hide the count
  // until after hydration or the server and client HTML would differ.
  const visibleCount = hydrated ? count : 0;

  return (
    <Button
      asChild
      variant="ghost"
      size="icon-lg"
      className="relative text-primary hover:text-primary"
    >
      <Link
        href="/cart"
        aria-label={
          visibleCount > 0
            ? `Cart, ${visibleCount} ${visibleCount === 1 ? "item" : "items"}`
            : "Cart"
        }
      >
        <ShoppingCart className="size-5" aria-hidden="true" />
        {visibleCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 flex size-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground"
          >
            {visibleCount > 99 ? "99+" : visibleCount}
          </span>
        ) : null}
      </Link>
    </Button>
  );
}
