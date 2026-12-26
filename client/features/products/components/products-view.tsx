"use client";

import {
  ArrowRight,
  ChevronDown,
  SlidersHorizontal,
  Store,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Popover } from "radix-ui";
import { useState, type ReactNode } from "react";
import { ProductCard } from "./product-card";
import { Button } from "@/shared/components/ui/button";
import { ApiError } from "@/shared/lib/api";
import { useShowBecomeSeller } from "@/features/auth/hooks";
import { useCategories, useProducts } from "@/features/products/hooks";

const PAGE_SIZE = 20;

const gridClass =
  "grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4";

const orderingOptions = [
  { value: "", label: "Newest" },
  { value: "price", label: "Price: Low to High" },
  { value: "-price", label: "Price: High to Low" },
  { value: "name", label: "Name: A–Z" },
];

const priceOptions = [
  { id: "any", label: "Any Price", minPrice: "", maxPrice: "" },
  { id: "0-100", label: "₹0 – ₹100", minPrice: "0", maxPrice: "100" },
  { id: "101-500", label: "₹101 – ₹500", minPrice: "101", maxPrice: "500" },
  {
    id: "501-1000",
    label: "₹501 – ₹1000",
    minPrice: "501",
    maxPrice: "1000",
  },
  { id: "1000+", label: "₹1000+", minPrice: "1000", maxPrice: "" },
];

type ProductListState = {
  search: string;
  /** Comma-separated category slugs. */
  category: string;
  minPrice: string;
  maxPrice: string;
  inStock: boolean;
  seller: string;
  ordering: string;
  page: number;
};

function parsePage(value: string | null): number {
  const page = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

function parseCategories(value: string | null): string {
  const slugs = (value ?? "")
    .split(",")
    .map((slug) => slug.trim())
    .filter(Boolean);
  return Array.from(new Set(slugs)).join(",");
}

function isOrdering(value: string): boolean {
  return orderingOptions.some((option) => option.value === value);
}

function parseState(params: URLSearchParams): ProductListState {
  const ordering = params.get("ordering") ?? "";
  return {
    search: params.get("search")?.trim() ?? "",
    category: parseCategories(params.get("category")),
    minPrice: params.get("min_price")?.trim() ?? "",
    maxPrice: params.get("max_price")?.trim() ?? "",
    inStock:
      params.get("in_stock") === "true" || params.get("in_stock") === "1",
    seller: params.get("seller")?.trim() ?? "",
    ordering: isOrdering(ordering) ? ordering : "",
    page: parsePage(params.get("page")),
  };
}

function productsHref(state: Partial<ProductListState>): string {
  const params = new URLSearchParams();
  if (state.search) {
    params.set("search", state.search);
  }
  if (state.category) {
    params.set("category", state.category);
  }
  if (state.minPrice) {
    params.set("min_price", state.minPrice);
  }
  if (state.maxPrice) {
    params.set("max_price", state.maxPrice);
  }
  if (state.inStock) {
    params.set("in_stock", "true");
  }
  if (state.seller) {
    params.set("seller", state.seller);
  }
  if (state.ordering) {
    params.set("ordering", state.ordering);
  }
  if (state.page && state.page > 1) {
    params.set("page", String(state.page));
  }
  const query = params.toString();
  return query ? `/products?${query}` : "/products";
}

function toggleSlug(category: string, slug: string): string {
  const slugs = category ? category.split(",") : [];
  const next = slugs.includes(slug)
    ? slugs.filter((item) => item !== slug)
    : [...slugs, slug];
  return next.join(",");
}

function FilterSection({
  id,
  title,
  role,
  collapsible,
  children,
}: {
  id: string;
  title: string;
  role: "group" | "radiogroup";
  collapsible: boolean;
  children: ReactNode;
}) {
  const heading = (
    <h3 id={id} className="text-sm font-semibold">
      {title}
    </h3>
  );

  return collapsible ? (
    <details className="group mt-4 border-t pt-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
        {heading}
        <ChevronDown
          className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div
        role={role}
        aria-labelledby={id}
        className="mt-3 flex flex-col gap-2"
      >
        {children}
      </div>
    </details>
  ) : (
    <div
      role={role}
      aria-labelledby={id}
      className="mt-4 flex flex-col gap-2 border-t pt-4"
    >
      {heading}
      {children}
    </div>
  );
}

export function ProductsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const state = parseState(searchParams);
  const {
    search,
    category,
    minPrice,
    maxPrice,
    inStock,
    seller,
    ordering,
    page,
  } = state;
  const selectedSlugs = category ? category.split(",") : [];

  const categories = useCategories();
  const showBecomeSeller = useShowBecomeSeller();
  const products = useProducts({
    category,
    search,
    minPrice,
    maxPrice,
    inStock,
    seller,
    ordering,
    page,
  });

  const hasFilters = Boolean(
    search || category || minPrice || maxPrice || inStock || seller,
  );
  const pageMissing =
    page > 1 &&
    products.isError &&
    products.error instanceof ApiError &&
    products.error.status === 404;

  const updateState = (changes: Partial<ProductListState>) => {
    router.push(productsHref({ ...state, page: 1, ...changes }));
  };

  const renderFilters = (
    idPrefix: string,
    className: string,
    collapsible = false,
  ) => (
    <div
      id={`product-filters-${idPrefix}`}
      className={className}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Filters</h2>
        <Link
          href="/products"
          className="text-sm font-medium text-primary hover:underline"
        >
          Clear All
        </Link>
      </div>

      <FilterSection
        id={`${idPrefix}-filter-category`}
        title="Category"
        role="group"
        collapsible={collapsible}
      >
        {categories.isPending ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            {Array.from({ length: 4 }, (_, index) => (
              <div
                key={index}
                className="h-4 w-32 animate-pulse rounded bg-muted"
              />
            ))}
            <span role="status" className="sr-only">
              Loading categories…
            </span>
          </div>
        ) : categories.isError ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Could not load categories.</span>
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0"
              onClick={() => categories.refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {categories.data.map((item) => (
              <li key={item.id}>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={selectedSlugs.includes(item.slug)}
                    onChange={() =>
                      updateState({
                        category: toggleSlug(category, item.slug),
                      })
                    }
                  />
                  <span>{item.name}</span>
                  <span className="text-xs text-muted-foreground">
                    ({item.product_count})
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </FilterSection>

      <FilterSection
        id={`${idPrefix}-filter-price`}
        title="Price Range"
        role="radiogroup"
        collapsible={collapsible}
      >
        {priceOptions.map((option) => (
          <label
            key={option.id}
            className="flex cursor-pointer items-center gap-2 text-sm"
          >
            <input
              type="radio"
              name={`${idPrefix}-price`}
              className="size-4 accent-primary"
              checked={
                minPrice === option.minPrice && maxPrice === option.maxPrice
              }
              onChange={() =>
                updateState({
                  minPrice: option.minPrice,
                  maxPrice: option.maxPrice,
                })
              }
            />
            {option.label}
          </label>
        ))}
      </FilterSection>

      <FilterSection
        id={`${idPrefix}-filter-rating`}
        title="Rating"
        role="group"
        collapsible={collapsible}
      >
        <p
          className={`text-xs text-muted-foreground ${
            collapsible ? "" : "mt-2"
          }`}
        >
          No ratings yet.
        </p>
      </FilterSection>
    </div>
  );

  const total = products.data?.count ?? 0;
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = products.data
    ? from + products.data.results.length - 1
    : 0;

  return (
    <div className="flex flex-col gap-6 pb-20 md:pb-0">
      <section
        aria-labelledby="products-heading"
        className="relative isolate overflow-hidden rounded-3xl bg-primary/10"
      >
        <Image
          src="/products-banner.jpg"
          alt=""
          fill
          preload
          sizes="(min-width: 768px) 55vw, 100vw"
          className="hidden object-cover object-right [mask-image:linear-gradient(to_right,transparent_35%,black_60%)] md:block"
        />
        <div className="relative flex flex-col gap-1.5 px-6 py-8 sm:px-10 sm:py-10 md:max-w-[48%]">
          <h1
            id="products-heading"
            className="text-3xl font-extrabold tracking-tight sm:text-4xl"
          >
            Our Products
          </h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Discover great products from local sellers
          </p>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="hidden min-w-0 flex-col gap-4 md:flex lg:sticky lg:top-24 lg:self-start">
          <Button
            type="button"
            variant="outline"
            className="hidden w-full justify-between md:flex lg:hidden"
            aria-expanded={filtersOpen}
            aria-controls="product-filters-desktop"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              Filters
            </span>
            <ChevronDown
              className={`size-4 transition-transform ${
                filtersOpen ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </Button>

          {renderFilters(
            "desktop",
            `rounded-2xl bg-card p-4 ring-1 ring-foreground/10 ${
              filtersOpen ? "hidden md:block" : "hidden lg:block"
            }`,
          )}

          {showBecomeSeller ? (
            <div className="hidden rounded-2xl bg-primary/10 p-4 ring-1 ring-primary/10 lg:block">
              <span className="flex size-10 items-center justify-center rounded-xl bg-card text-primary shadow-sm">
                <Store className="size-5" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-semibold">Become a Seller</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Start your online store with Bazaar
              </p>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="mt-3 rounded-full border-primary text-primary hover:bg-primary hover:text-primary-foreground"
              >
                <Link href="/become-seller">
                  Register Now
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          ) : null}
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          {search ? (
            <p className="text-sm text-muted-foreground">
              Results for “{search}”
            </p>
          ) : null}

          {seller ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center rounded-full bg-primary/5 px-3 py-1 text-xs font-medium text-primary">
                Seller: {seller}
              </span>
              <Link
                href={productsHref({ ...state, seller: "", page: 1 })}
                aria-label="Remove seller filter"
                className="text-xs text-muted-foreground hover:text-primary hover:underline"
              >
                Clear
              </Link>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {products.data && products.data.results.length > 0 ? (
              <p className="whitespace-nowrap text-sm text-muted-foreground">
                Showing {from}–{to} of {total} products
              </p>
            ) : null}
            <div className="relative ml-auto hidden h-9 shrink-0 items-center gap-1 rounded-full border border-input bg-background pl-3 pr-1 focus-within:ring-3 focus-within:ring-ring md:flex">
              <SlidersHorizontal
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span
                aria-hidden="true"
                className="text-sm text-muted-foreground"
              >
                Sort by:
              </span>
              <div className="relative">
                <select
                  aria-label="Sort by"
                  value={ordering}
                  onChange={(event) =>
                    updateState({ ordering: event.target.value })
                  }
                  className="h-9 appearance-none bg-transparent pl-1 pr-7 text-sm font-medium outline-none"
                >
                  {orderingOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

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
            <div className="rounded-2xl bg-card p-8 text-center ring-1 ring-foreground/10">
              {pageMissing ? (
                <>
                  <p className="font-medium">No products on this page</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    That page doesn’t exist.
                  </p>
                  <Button asChild variant="outline" className="mt-4">
                    <Link href={productsHref({ ...state, page: 1 })}>
                      Back to page 1
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  <p className="font-medium">Could not load products</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Check your connection and try again.
                  </p>
                  <Button
                    variant="outline"
                    className="mt-4"
                    onClick={() => products.refetch()}
                  >
                    Try again
                  </Button>
                </>
              )}
            </div>
          ) : products.data.results.length === 0 ? (
            <div className="rounded-2xl bg-card p-8 text-center ring-1 ring-foreground/10">
              <p className="font-medium">No products found</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {hasFilters
                  ? "Try a different search or filter."
                  : "Check back soon."}
              </p>
              {hasFilters ? (
                <Button asChild variant="outline" className="mt-4">
                  <Link href="/products">Clear filters</Link>
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <h2 className="sr-only">Products</h2>
              <ul className={gridClass}>
                {products.data.results.map((product) => (
                  <li key={product.id}>
                    <ProductCard product={product} />
                  </li>
                ))}
              </ul>

              {products.data.previous || products.data.next ? (
                <nav
                  aria-label="Pagination"
                  className="flex items-center justify-center gap-3 pt-2"
                >
                  {products.data.previous ? (
                    <Button asChild variant="outline">
                      <Link href={productsHref({ ...state, page: page - 1 })}>
                        Previous
                      </Link>
                    </Button>
                  ) : (
                    <Button variant="outline" disabled>
                      Previous
                    </Button>
                  )}
                  <span className="text-sm text-muted-foreground">
                    Page {page}
                  </span>
                  {products.data.next ? (
                    <Button asChild variant="outline">
                      <Link href={productsHref({ ...state, page: page + 1 })}>
                        Next
                      </Link>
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
      </div>

      <Popover.Root>
        <Popover.Trigger asChild>
          <Button
            type="button"
            size="icon-lg"
            className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-40 size-14 rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/95 md:hidden"
            aria-label="Open filters and sort"
          >
            <SlidersHorizontal
              className="size-6 text-primary-foreground"
              aria-hidden="true"
            />
          </Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            side="top"
            align="end"
            sideOffset={12}
            collisionPadding={16}
            className="z-50 max-h-[65dvh] w-[calc(100vw-2rem)] max-w-xs overflow-y-auto overscroll-contain rounded-2xl border bg-card p-4 text-card-foreground shadow-xl outline-none md:hidden"
          >
            <div className="flex items-center justify-between gap-4">
              <Popover.Title className="text-lg font-semibold">
                Filters &amp; Sort
              </Popover.Title>
              <Popover.Close asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Close filters and sort"
                >
                  <X aria-hidden="true" />
                </Button>
              </Popover.Close>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <label
                htmlFor="mobile-sort-by"
                className="text-sm font-semibold"
              >
                Sort by
              </label>
              <select
                id="mobile-sort-by"
                value={ordering}
                onChange={(event) =>
                  updateState({ ordering: event.target.value })
                }
                className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
              >
                {orderingOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {renderFilters("mobile", "mt-4 border-t pt-4", true)}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
