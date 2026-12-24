"use client";

import { ImageIcon, Minus, Plus, ShoppingCart } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { useCartStore } from "@/features/cart/store";
import { formatPrice } from "@/shared/lib/format";
import type { Product } from "@/features/products/types";
import { useHydrated } from "@/shared/hooks/use-hydrated";

export function ProductCard({
  product,
  actionLabel = "Add",
}: {
  product: Product;
  actionLabel?: string;
}) {
  const hydrated = useHydrated();
  const addItem = useCartStore((state) => state.addItem);
  const quantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === product.id)?.quantity ?? 0,
  );
  const setQuantity = useCartStore((state) => state.setQuantity);
  const outOfStock = product.stock <= 0;

  const handleAdd = () => {
    addItem({
      productId: product.id,
      name: product.name,
      price: product.price,
      imageUrl: product.image_url,
      sellerUsername: product.seller_username,
      stock: product.stock,
    });
  };

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10 transition-shadow hover:shadow-lg hover:shadow-primary/5">
      <div className="relative aspect-square w-full overflow-hidden bg-muted">
        <Link
          href={`/products/${product.id}`}
          tabIndex={-1}
          aria-hidden="true"
          className="relative block h-full outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {product.image_url ? (
            <Image
              src={product.image_url}
              alt={product.name}
              fill
              sizes="(min-width: 1280px) 16vw, (min-width: 1024px) 20vw, (min-width: 640px) 33vw, 50vw"
              className="object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <span className="flex h-full items-center justify-center text-muted-foreground">
              <ImageIcon className="size-10" aria-hidden="true" />
            </span>
          )}
        </Link>
        {outOfStock ? (
          <Badge variant="destructive" className="absolute left-3 top-3">
            Out of stock
          </Badge>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug">
          <Link
            href={`/products/${product.id}`}
            className="outline-none hover:text-primary focus-visible:underline"
          >
            {product.name}
          </Link>
        </h3>
        <p className="break-words text-xs text-muted-foreground">
          by {product.seller_username}
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
          <span className="text-base font-bold">
            {formatPrice(product.price)}
          </span>
          {hydrated && quantity > 0 ? (
            <div className="flex items-center rounded-lg border border-input">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="rounded-md"
                aria-label={`Decrease quantity for ${product.name}`}
                onClick={() => setQuantity(product.id, quantity - 1)}
              >
                <Minus aria-hidden="true" />
              </Button>
              <span
                aria-live="polite"
                className="min-w-6 text-center text-sm font-semibold"
              >
                {quantity}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="rounded-md"
                aria-label={`Increase quantity for ${product.name}`}
                disabled={quantity >= product.stock}
                onClick={() => setQuantity(product.id, quantity + 1)}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              className="rounded-md px-3"
              aria-label={
                outOfStock
                  ? `${product.name} is out of stock`
                  : `Add ${product.name} to cart`
              }
              disabled={outOfStock}
              onClick={handleAdd}
            >
              <ShoppingCart aria-hidden="true" />
              <span className="whitespace-nowrap">
                {outOfStock ? "Out of stock" : actionLabel}
              </span>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
