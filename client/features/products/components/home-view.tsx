"use client";

import {
  Apple,
  ArrowRight,
  Dumbbell,
  Ellipsis,
  Handshake,
  Headphones,
  Headset,
  Package,
  ShieldCheck,
  Shirt,
  ShoppingBasket,
  Sofa,
  Sparkles,
  Truck,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { ProductCard } from "./product-card";
import { Button } from "@/shared/components/ui/button";
import { useCategories, useProducts } from "@/features/products/hooks";
import type { Category } from "@/features/products/types";
import { categoryImage } from "@/features/products/category-images";
import { cn } from "@/shared/lib/utils";

const categoryIcons: Record<string, LucideIcon> = {
  "fresh-produce": Apple,
  groceries: ShoppingBasket,
  fashion: Shirt,
  "home-living": Sofa,
  electronics: Headphones,
  "beauty-care": Sparkles,
  sports: Dumbbell,
};

const trustItems = [
  { icon: Truck, label: "Fast & Reliable Delivery" },
  { icon: ShieldCheck, label: "Secure Checkout · Cash on Delivery" },
  { icon: Handshake, label: "Support Local Businesses" },
  { icon: Headset, label: "Help & Contact" },
];

const promos = [
  {
    title: "Fresh & Healthy Produce",
    subtitle: "From Local Farmers",
    cta: "Shop Fresh",
    href: "/products?category=fresh-produce",
    image: "/promo-produce.jpg",
    imageAlt: "Fresh greens and tomatoes from local farmers",
    imageFirst: true,
  },
  {
    title: "Trendy Fashion Local Styles",
    cta: "Shop Fashion",
    href: "/products?category=fashion",
    image: "/promo-fashion.jpg",
    imageAlt: "A rack of colourful clothing from local sellers",
    imageFirst: false,
  },
];

const gridClass =
  "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6";

const tileClass =
  "group flex flex-col items-center gap-2 rounded-xl p-2 text-center outline-none transition-colors hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring";

const tileIconClass =
  "flex size-14 items-center justify-center overflow-hidden rounded-2xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground";

function Hero() {
  return (
    <section
      aria-labelledby="hero-heading"
      className="relative isolate mx-4 overflow-hidden rounded-2xl bg-background pb-16 sm:mx-6 md:mx-auto md:aspect-[2.8] md:w-[calc(100%-3rem)] md:max-w-7xl md:rounded-3xl md:pb-0"
    >
      <Image
        src="/hero-market.jpg"
        alt="A smiling shopper carrying bags at a local market"
        fill
        sizes="100vw"
        className="object-cover object-[50%_30%] md:hidden"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-background/80 md:hidden"
      />

      <Image
        src="/hero-background.png"
        alt="A shopper browsing a neighborhood market with shopping bags."
        fill
        sizes="100vw"
        className="hidden object-cover object-center md:block"
      />

      <div className="relative mx-auto flex w-full max-w-7xl flex-col items-start gap-5 px-4 py-10 sm:px-6 md:absolute md:inset-0 md:justify-center md:gap-2 md:max-w-none md:px-[5.5%] md:py-0">
        <p className="text-4xl font-extrabold tracking-tight text-primary sm:text-5xl md:mb-1 md:text-4xl lg:text-5xl">
          Bazaar
        </p>
        <h1
          id="hero-heading"
          className="max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl md:max-w-[55%] md:text-4xl lg:text-5xl"
        >
          Local Markets. Online.
        </h1>
        <p className="max-w-md text-base text-muted-foreground sm:text-lg md:max-w-[44%]">
          Discover great products from local sellers in your community.
        </p>
        <Button
          asChild
          size="lg"
          className="h-12 rounded-full px-7 text-base font-semibold shadow-lg shadow-primary/25 md:mt-2 md:border-2 md:border-white md:px-6 md:shadow-primary/40 md:hover:scale-105 md:hover:bg-primary/95"
        >
          <Link
            href="/products"
            aria-label="Shop Now"
            className="md:focus-visible:ring-3"
          >
            Shop Now
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </section>
  );
}

function CategoryTile({ category }: { category: Category }) {
  const image = categoryImage(category.slug);
  const Icon = categoryIcons[category.slug] ?? Package;
  return (
    <Link href={`/products?category=${category.slug}`} className={tileClass}>
      <span className={tileIconClass}>
        {image ? (
          <Image
            src={image}
            alt=""
            width={56}
            height={56}
            className="size-full object-cover"
          />
        ) : (
          <Icon className="size-7" strokeWidth={1.5} aria-hidden="true" />
        )}
      </span>
      <span className="text-xs font-medium leading-tight">{category.name}</span>
    </Link>
  );
}

function CategoryStrip() {
  const categories = useCategories();

  return (
    <section
      aria-labelledby="categories-heading"
      className="relative z-10 mx-auto -mt-12 w-full max-w-7xl px-4 sm:px-6"
    >
      <div className="rounded-3xl bg-card p-5 shadow-xl shadow-primary/5 ring-1 ring-foreground/5 sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:gap-6">
          <h2
            id="categories-heading"
            className="shrink-0 text-lg font-semibold leading-tight md:max-w-28"
          >
            Shop by Category
          </h2>
          <div className="hidden h-16 w-px shrink-0 bg-primary/15 md:block" />

          {categories.isPending ? (
            <div
              className="grid flex-1 grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-8"
              aria-busy="true"
            >
              {Array.from({ length: 8 }, (_, index) => (
                <div
                  key={index}
                  className="flex flex-col items-center gap-2 p-2"
                >
                  <div className="size-14 animate-pulse rounded-2xl bg-primary/10" />
                  <div className="h-3 w-14 animate-pulse rounded bg-muted" />
                </div>
              ))}
              <span role="status" className="sr-only">
                Loading categories…
              </span>
            </div>
          ) : categories.isError ? (
            <div className="flex flex-1 flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>Could not load categories.</span>
              <Button variant="link" onClick={() => categories.refetch()}>
                Try again
              </Button>
            </div>
          ) : (
            <div className="grid flex-1 grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-8">
              {categories.data.map((category) => (
                <CategoryTile key={category.id} category={category} />
              ))}
              <Link href="/products" className={tileClass}>
                <span className={tileIconClass}>
                  <Ellipsis
                    className="size-7"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </span>
                <span className="text-xs font-medium leading-tight">More</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function TopPicks() {
  const products = useProducts();
  const picks = products.data?.results.slice(0, 8) ?? [];

  return (
    <section
      aria-labelledby="top-picks-heading"
      className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6"
    >
      <div className="flex items-center justify-between gap-4">
        <h2
          id="top-picks-heading"
          className="flex items-center gap-2.5 text-xl font-bold sm:text-2xl"
        >
          <span
            aria-hidden="true"
            className="h-6 w-1.5 rounded-full bg-primary"
          />
          Top Picks
        </h2>
        <Link
          href="/products"
          className="flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          View All
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-5">
        {products.isPending ? (
          <div className={gridClass} aria-busy="true">
            {Array.from({ length: 8 }, (_, index) => (
              <div
                key={index}
                className="aspect-3/4 animate-pulse rounded-2xl bg-muted"
              />
            ))}
            <span role="status" className="sr-only">
              Loading products…
            </span>
          </div>
        ) : products.isError ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>Could not load products.</span>
            <Button variant="outline" onClick={() => products.refetch()}>
              Try again
            </Button>
          </div>
        ) : picks.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No products yet. Check back soon.
          </p>
        ) : (
          <ul className={gridClass}>
            {picks.map((product) => (
              <li key={product.id}>
                <ProductCard product={product} actionLabel="Add" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function TrustStrip() {
  return (
    <section
      aria-label="Why shop with Bazaar"
      className="mx-auto w-full max-w-7xl px-4 pb-8 sm:px-6"
    >
      <ul className="grid grid-cols-1 gap-4 rounded-2xl bg-primary/10 px-5 py-5 ring-1 ring-primary/10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4 lg:gap-0">
        {trustItems.map(({ icon: Icon, label }, index) => (
          <li
            key={label}
            className={cn(
              "flex items-center gap-3 lg:px-6 lg:first:pl-0 lg:last:pr-0",
              index > 0 && "lg:border-l lg:border-primary/15",
            )}
          >
            <Icon
              className="size-7 shrink-0 text-foreground"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span className="text-sm font-medium leading-snug">{label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PromoBanners() {
  return (
    <section
      aria-label="Shop promotions"
      className="mx-auto grid w-full max-w-7xl gap-4 px-4 pb-12 sm:px-6 md:grid-cols-2"
    >
      {promos.map((promo) => (
        <article
          key={promo.title}
          className={cn(
            "flex flex-col overflow-hidden rounded-3xl bg-primary/10 ring-1 ring-primary/10 sm:flex-row",
            !promo.imageFirst && "sm:flex-row-reverse",
          )}
        >
          <div className="relative h-36 w-full shrink-0 sm:h-auto sm:min-h-44 sm:w-[42%]">
            <Image
              src={promo.image}
              alt={promo.imageAlt}
              fill
              sizes="(min-width: 640px) 20rem, 100vw"
              className="object-cover"
            />
          </div>
          <div className="flex flex-1 flex-col items-start justify-center gap-1 p-5 sm:p-6">
            <h2 className="text-xl font-bold leading-tight sm:text-2xl">
              {promo.title}
            </h2>
            {promo.subtitle ? (
              <p className="text-sm text-muted-foreground">{promo.subtitle}</p>
            ) : null}
            <Button
              asChild
              size="sm"
              className="mt-3 rounded-full bg-foreground px-4 text-background hover:bg-foreground/85"
            >
              <Link href={promo.href}>
                {promo.cta}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </article>
      ))}
    </section>
  );
}

export function HomeView() {
  return (
    <>
      <Hero />
      <CategoryStrip />
      <TopPicks />
      <TrustStrip />
      <PromoBanners />
    </>
  );
}
