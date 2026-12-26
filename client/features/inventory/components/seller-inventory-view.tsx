"use client";

import { ImageIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { SellerGate } from "@/features/auth/components/seller-gate";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { ApiError } from "@/shared/lib/api";
import { formatPrice } from "@/shared/lib/format";
import { useMyProducts } from "@/features/products/hooks";
import { useUpdateStock } from "@/features/inventory/hooks";
import type { Product } from "@/features/products/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function firstMessage(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === "string") {
    return value[0];
  }
  return undefined;
}

function stockErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "Could not update stock. Please try again.";
  }
  if (isRecord(error.data)) {
    const message =
      firstMessage(error.data.stock) ?? firstMessage(error.data.detail);
    if (message) {
      return message;
    }
  }
  return error.message;
}

function InventoryThumbnail({ product }: { product: Product }) {
  return (
    <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
      {product.image_url ? (
        <Image
          src={product.image_url}
          alt=""
          fill
          sizes="56px"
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

function StockBadge({ product }: { product: Product }) {
  if (product.stock === 0) {
    return <Badge variant="destructive">Out of stock</Badge>;
  }
  if (product.is_low_stock) {
    return <Badge variant="secondary">Low stock</Badge>;
  }
  return null;
}

function StockEditor({ product }: { product: Product }) {
  const update = useUpdateStock();
  const [value, setValue] = useState(String(product.stock));
  const [lastStock, setLastStock] = useState(product.stock);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (product.stock !== lastStock) {
    setLastStock(product.stock);
    setValue(String(product.stock));
  }

  const inputId = `stock-${product.id}`;
  const errorId = `stock-error-${product.id}`;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (update.isPending) {
      return;
    }
    setSaved(false);
    const stock = Number(value);
    if (!value.trim() || !Number.isInteger(stock) || stock < 0) {
      setError("Enter a whole number of items (0 or more).");
      return;
    }
    setError(null);
    update.mutate(
      { id: product.id, stock },
      {
        onSuccess: (updated) => {
          setValue(String(updated.stock));
          setSaved(true);
        },
        onError: (updateError) => setError(stockErrorMessage(updateError)),
      },
    );
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex flex-wrap items-start gap-2"
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={inputId} className="sr-only">
          Stock for {product.name}
        </Label>
        <Input
          id={inputId}
          name="stock"
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
            setSaved(false);
          }}
          disabled={update.isPending}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="w-24"
        />
      </div>
      <Button
        type="submit"
        variant="outline"
        size="sm"
        className="h-8"
        disabled={update.isPending}
        aria-label={`Save stock for ${product.name}`}
      >
        {update.isPending ? "Saving…" : "Save"}
      </Button>
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="w-full text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}
      {saved ? (
        <p
          role="status"
          className="w-full text-xs text-emerald-700 dark:text-emerald-400"
        >
          Stock updated
        </p>
      ) : null}
    </form>
  );
}

function InventorySkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      {Array.from({ length: 3 }, (_, index) => (
        <div
          key={index}
          className="h-20 animate-pulse rounded-2xl bg-muted"
        />
      ))}
      <span role="status" className="sr-only">
        Loading your inventory…
      </span>
    </div>
  );
}

function InventoryContent() {
  const [page, setPage] = useState(1);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const inventory = useMyProducts({
    page,
    ordering: "stock",
    lowStock: lowStockOnly,
  });

  if (inventory.isPending) {
    return <InventorySkeleton />;
  }

  if (inventory.isError) {
    if (inventory.error instanceof ApiError && inventory.error.status === 404) {
      return (
        <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
          <p className="font-medium">No products on this page</p>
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
        <p className="font-medium">Could not load your inventory</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Check your connection and try again.
        </p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => inventory.refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }

  const results = inventory.data.results;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex w-fit items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(event) => {
              setLowStockOnly(event.target.checked);
              setPage(1);
            }}
            className="size-4 accent-primary"
          />
          Low stock only
        </label>
        <p className="text-sm text-muted-foreground">
          {inventory.data.count}{" "}
          {inventory.data.count === 1 ? "product" : "products"} · lowest stock
          first
        </p>
      </div>

      {results.length === 0 ? (
        page > 1 ? (
          <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
            <p className="font-medium">No products on this page</p>
            <p className="mt-1 text-sm text-muted-foreground">
              There may have been changes to your listings.
            </p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => setPage(1)}
            >
              Back to page 1
            </Button>
          </div>
        ) : lowStockOnly ? (
          <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
            <p className="font-medium">No low-stock products</p>
            <p className="mt-1 text-sm text-muted-foreground">
              All your products have healthy stock levels.
            </p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => {
                setLowStockOnly(false);
                setPage(1);
              }}
            >
              Show all products
            </Button>
          </div>
        ) : (
          <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
            <p className="font-medium">You have not listed any products yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add a product to start tracking its stock.
            </p>
            <Button asChild variant="outline" className="mt-4">
              <Link href="/seller/products">Add a product</Link>
            </Button>
          </div>
        )
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {results.map((product) => (
              <li
                key={product.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl bg-card p-3 ring-1 ring-foreground/10"
              >
                <InventoryThumbnail product={product} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{product.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{formatPrice(product.price)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{product.stock} in stock</span>
                    <StockBadge product={product} />
                  </div>
                </div>
                <StockEditor product={product} />
              </li>
            ))}
          </ul>

          {inventory.data.previous || inventory.data.next || page > 1 ? (
            <nav
              aria-label="Pagination"
              className="flex items-center justify-center gap-3 pt-1"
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
                disabled={!inventory.data.next}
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

export function SellerInventoryView() {
  return (
    <SellerGate requires="manage_products">
      <InventoryContent />
    </SellerGate>
  );
}
