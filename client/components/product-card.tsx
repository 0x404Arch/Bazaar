"use client";

import { Heart, ImageIcon, ShoppingCart } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCartStore } from "@/lib/cart";
import { formatPrice, type Product } from "@/lib/catalog";

export function ProductCard({
  product,
  actionLabel = "Add to Cart",
}: {
  product: Product;
  actionLabel?: string;
}) {
  const addItem = useCartStore((state) => state.addItem);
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
          className="relative block h-full outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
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
        {/* Wishlist arrives in Phase 5, so the heart is decorative for now. */}
        <Heart
          className="pointer-events-none absolute right-3 top-3 size-5 text-foreground/60"
          aria-hidden="true"
        />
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
        <p className="text-xs text-muted-foreground">
          by {product.seller_username}
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
          <span className="text-base font-bold">
            {formatPrice(product.price)}
          </span>
          <Button
            type="button"
            size="sm"
            className="rounded-full px-3"
            aria-label={outOfStock ? "Out of stock" : "Add to Cart"}
            disabled={outOfStock}
            onClick={handleAdd}
          >
            <ShoppingCart aria-hidden="true" />
            <span className="whitespace-nowrap">
              {outOfStock ? "Out of stock" : actionLabel}
            </span>
          </Button>
        </div>
      </div>
    </article>
  );
}
