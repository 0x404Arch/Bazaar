"use client";

import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  CircleCheck,
  Heart,
  ImageIcon,
  Leaf,
  Minus,
  PackageX,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
  Truck,
  ZoomIn,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/shared/components/ui/button";
import { ApiError } from "@/shared/lib/api";
import { useCartStore } from "@/features/cart/store";
import { formatPrice } from "@/shared/lib/format";
import { useProduct } from "@/features/products/hooks";
import type { Product } from "@/features/products/types";
import { cn } from "@/shared/lib/utils";

const trustItems = [
  { icon: Leaf, label: "Fresh Quality" },
  { icon: ShieldCheck, label: "Local Seller" },
  { icon: Truck, label: "Fast Delivery" },
];

const tabs = [
  { id: "description", label: "Description" },
  { id: "specifications", label: "Specifications" },
  { id: "reviews", label: "Reviews" },
] as const;

type TabId = (typeof tabs)[number]["id"];

function stockLabel(stock: number): string {
  if (stock <= 0) {
    return "Out of Stock";
  }
  if (stock <= 5) {
    return `Only ${stock} left`;
  }
  return `In Stock · ${stock} available`;
}

function Gallery({ product }: { product: Product }) {
  if (!product.image_url) {
    return (
      <div className="flex aspect-square w-full items-center justify-center rounded-3xl bg-muted text-muted-foreground md:w-72 lg:w-80">
        <ImageIcon className="size-16" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      {/* Only one real product image exists, so there is a single thumbnail. */}
      <div className="flex flex-col gap-2">
        <div className="relative size-14 shrink-0 overflow-hidden rounded-xl ring-2 ring-primary sm:size-16">
          <Image
            src={product.image_url}
            alt=""
            fill
            sizes="64px"
            className="object-cover"
          />
        </div>
      </div>
      <div className="relative aspect-square w-full min-w-0 flex-1 overflow-hidden rounded-3xl bg-muted md:w-72 md:flex-none lg:w-80">
        <Image
          src={product.image_url}
          alt={product.name}
          fill
          preload
          sizes="(min-width: 768px) 20rem, 100vw"
          className="object-cover"
        />
        <a
          href={product.image_url}
          target="_blank"
          rel="noreferrer"
          aria-label={`View larger image of ${product.name}`}
          className="absolute bottom-3 right-3 flex size-10 items-center justify-center rounded-full bg-background text-foreground shadow-md outline-none transition-colors hover:text-primary focus-visible:ring-3 focus-visible:ring-ring"
        >
          <ZoomIn className="size-5" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

function Breadcrumb({ product }: { product: Product }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <li>
          <Link href="/" className="hover:text-primary">
            Home
          </Link>
        </li>
        <li aria-hidden="true">
          <ChevronRight className="size-4" />
        </li>
        <li>
          <Link
            href={`/products?category=${product.category_slug}`}
            className="hover:text-primary"
          >
            {product.category_name}
          </Link>
        </li>
        <li aria-hidden="true">
          <ChevronRight className="size-4" />
        </li>
        <li aria-current="page" className="font-medium text-foreground">
          {product.name}
        </li>
      </ol>
    </nav>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <h1 className="sr-only">Loading product</h1>
      <div className="h-5 w-56 animate-pulse rounded bg-muted" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="grid gap-6 md:grid-cols-[auto_minmax(0,1fr)]">
            <div className="aspect-square w-full animate-pulse rounded-3xl bg-muted md:w-72 lg:w-80" />
            <div className="flex flex-col gap-4">
              <div className="h-9 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-4 w-32 animate-pulse rounded bg-muted" />
              <div className="h-8 w-24 animate-pulse rounded bg-muted" />
              <div className="h-20 w-full animate-pulse rounded bg-muted" />
            </div>
          </div>
          <div className="h-16 w-full animate-pulse rounded-2xl bg-muted" />
          <div className="h-32 w-full animate-pulse rounded-3xl bg-muted" />
        </div>
        <div className="flex flex-col gap-4">
          <div className="h-40 w-full animate-pulse rounded-2xl bg-muted" />
          <div className="h-48 w-full animate-pulse rounded-2xl bg-muted" />
        </div>
      </div>
      <span role="status" className="sr-only">
        Loading product…
      </span>
    </div>
  );
}

export function ProductDetail() {
  const params = useParams<{ id: string }>();
  // Remount per product so notice and tab state cannot leak between products.
  return <ProductDetailFor key={params.id} id={params.id} />;
}

function ProductDetailFor({ id }: { id: string }) {
  const { data: product, isPending, isError, error, refetch } = useProduct(id);
  const addItem = useCartStore((state) => state.addItem);
  const setCartQuantity = useCartStore((state) => state.setQuantity);
  const quantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === Number(id))?.quantity ?? 0,
  );
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<TabId>("description");
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  if (isPending) {
    return <ProductDetailSkeleton />;
  }

  if (isError) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <div className="rounded-3xl bg-card p-8 text-center ring-1 ring-foreground/10">
        <h1 className="text-xl font-semibold">
          {notFound ? "Product not found" : "Could not load this product"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {notFound
            ? "It may have been removed by the seller."
            : "Check your connection and try again."}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline">
            <Link href="/products">
              <ArrowLeft aria-hidden="true" />
              Back to products
            </Link>
          </Button>
          {notFound ? null : (
            <Button onClick={() => refetch()}>Try again</Button>
          )}
        </div>
      </div>
    );
  }

  if (!product) {
    return null;
  }

  const outOfStock = product.stock <= 0;

  const addToCart = () => {
    addItem({
      productId: product.id,
      name: product.name,
      price: product.price,
      imageUrl: product.image_url,
      sellerUsername: product.seller_username,
      stock: product.stock,
    });
  };

  const handleAddToCart = () => {
    addToCart();
    setNotice(`Added ${product.name} to your cart.`);
  };

  const handleBuyNow = () => {
    if (quantity === 0) {
      addToCart();
    }
    router.push("/cart");
  };

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex === null) {
      return;
    }
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    setActiveTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb product={product} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="grid gap-6 rounded-3xl bg-card p-4 ring-1 ring-foreground/10 sm:p-6 md:grid-cols-[auto_minmax(0,1fr)]">
            <Gallery product={product} />

            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-col gap-2">
                <h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">
                  {product.name}
                </h1>
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Star className="size-4" aria-hidden="true" />
                  No reviews yet
                </p>
              </div>

              <p className="text-3xl font-bold">
                {formatPrice(product.price)}
              </p>

              <p className="break-words whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                {product.description || "No description provided."}
              </p>

              <div className="flex flex-col gap-2 border-t pt-4 text-sm">
                <p
                  className={cn(
                    "flex items-center gap-1.5 font-medium",
                    outOfStock
                      ? "text-destructive"
                      : "text-emerald-700 dark:text-emerald-400",
                  )}
                >
                  {outOfStock ? (
                    <PackageX className="size-4" aria-hidden="true" />
                  ) : (
                    <CircleCheck className="size-4" aria-hidden="true" />
                  )}
                  {stockLabel(product.stock)}
                </p>
                <p className="flex items-center gap-1.5 text-muted-foreground">
                  <Store className="size-4" aria-hidden="true" />
                  Sold by: {product.seller_username}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {quantity > 0 ? (
                  <div className="flex items-center rounded-full border border-input">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="rounded-full"
                      aria-label={`Decrease quantity for ${product.name}`}
                      onClick={() => setCartQuantity(product.id, quantity - 1)}
                    >
                      <Minus aria-hidden="true" />
                    </Button>
                    <span
                      aria-live="polite"
                      className="min-w-8 text-center text-sm font-medium"
                    >
                      {quantity}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="rounded-full"
                      aria-label={`Increase quantity for ${product.name}`}
                      disabled={quantity >= product.stock}
                      onClick={() => setCartQuantity(product.id, quantity + 1)}
                    >
                      <Plus aria-hidden="true" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    className="h-10 rounded-md px-5"
                    aria-label={
                      outOfStock
                        ? `${product.name} is out of stock`
                        : `Add ${product.name} to cart`
                    }
                    disabled={outOfStock}
                    onClick={handleAddToCart}
                  >
                    <ShoppingCart aria-hidden="true" />
                    Add
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-full border-primary text-primary hover:bg-primary hover:text-primary-foreground"
                  disabled={outOfStock}
                  onClick={handleBuyNow}
                >
                  Buy Now
                </Button>
              </div>

              <p role="status" className="text-sm text-muted-foreground">
                {notice}
              </p>
            </div>
          </div>

          <section aria-label="Why shop with Bazaar">
            <ul className="grid grid-cols-1 gap-3 rounded-2xl bg-primary/5 px-4 py-4 ring-1 ring-primary/10 sm:grid-cols-3">
              {trustItems.map(({ icon: Icon, label }) => (
                <li
                  key={label}
                  className="flex items-center justify-center gap-2 text-sm font-medium"
                >
                  <Icon
                    className="size-5 text-primary"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {label}
                </li>
              ))}
            </ul>
          </section>

          <section
            aria-label="Product information"
            className="rounded-3xl bg-card p-4 ring-1 ring-foreground/10 sm:p-6"
          >
            <div
              role="tablist"
              aria-label="Product information"
              className="flex gap-1 overflow-x-auto border-b"
            >
              {tabs.map((tab, index) => {
                const selected = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    ref={(node) => {
                      tabRefs.current[tab.id] = node;
                    }}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={selected}
                    aria-controls={`panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                    className={cn(
                      "border-b-2 px-3 py-2.5 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring",
                      selected
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              id={`panel-${activeTab}`}
              aria-labelledby={`tab-${activeTab}`}
              tabIndex={0}
              className="pt-4 outline-none focus-visible:ring-3 focus-visible:ring-ring"
            >
              {activeTab === "description" ? (
                <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {product.description || "No description provided."}
                </p>
              ) : activeTab === "specifications" ? (
                <p className="text-sm text-muted-foreground">
                  No specifications provided.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No reviews yet.
                </p>
              )}
            </div>
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <section
            aria-labelledby="seller-heading"
            className="rounded-2xl bg-primary/10 p-4 ring-1 ring-primary/10"
          >
            <h2 id="seller-heading" className="text-sm font-bold">
              About the Seller
            </h2>
            <div className="mt-3 flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-sm">
                <Store className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {product.seller_username}
                </p>
                <p className="text-xs text-muted-foreground">
                  Seller on Bazaar
                </p>
              </div>
            </div>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="mt-4 w-full rounded-full border-primary text-primary hover:bg-primary hover:text-primary-foreground"
            >
              <Link
                href={`/products?seller=${encodeURIComponent(product.seller_username)}`}
              >
                Visit Store
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </section>

          <section className="flex flex-col items-center gap-3 rounded-2xl bg-primary/5 p-4 text-center ring-1 ring-primary/10">
            <Image
              src="/support-local.jpg"
              alt="Illustration of a local market stall"
              width={160}
              height={98}
              className="h-auto w-full max-w-40 rounded-xl object-cover"
            />
            <h2 className="text-lg font-bold leading-tight text-primary">
              Support Local{" "}
              <br />
              Shop Local{" "}
              <Heart className="inline size-4 fill-primary" aria-hidden="true" />
            </h2>
          </section>
        </aside>
      </div>
    </div>
  );
}
