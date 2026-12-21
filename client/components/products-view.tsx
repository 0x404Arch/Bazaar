"use client";

import {
  ArrowRight,
  ChevronDown,
  Search,
  SlidersHorizontal,
  Store,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import type { FormEvent, ReactNode } from "react";
import { ProductCard } from "@/components/product-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { useCategories, useProducts, type Category } from "@/lib/catalog";
import { categoryImage } from "@/lib/category-images";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;
const CHIP_LIMIT = 7;

const gridClass =
  "grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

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

const menuItemClass =
  "flex cursor-pointer items-center rounded-md px-2 py-1.5 text-sm outline-none data-highlighted:bg-muted";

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

function CategoryChip({
  href,
  active,
  icon,
  children,
}: {
  href: string;
  active: boolean;
  icon?: string | null;
  children: ReactNode;
}) {
  return (
    <Button
      asChild
      variant={active ? "default" : "outline"}
      size="sm"
      className={cn(
        "h-8 gap-1 rounded-full px-2 text-xs",
        active
          ? "shadow-sm shadow-primary/25"
          : "border-primary/15 bg-primary/5 hover:bg-primary/10",
      )}
    >
      <Link href={href} aria-current={active ? "page" : undefined}>
        {icon ? (
          <Image
            src={icon}
            alt=""
            width={16}
            height={16}
            className="size-3.5 rounded-full object-cover"
          />
        ) : null}
        {children}
      </Link>
    </Button>
  );
}

function MoreCategoriesMenu({
  href,
  overflow,
  allHref,
}: {
  href: (slug: string) => string;
  overflow: Category[];
  allHref: string;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1 rounded-full border border-primary/15 bg-primary/5 px-2.5 text-xs font-medium outline-none transition-colors hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          More
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          className="z-50 min-w-44 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md outline-none"
        >
          {overflow.map((category) => (
            <DropdownMenu.Item
              key={category.id}
              asChild
              className={menuItemClass}
            >
              <Link href={href(category.slug)}>{category.name}</Link>
            </DropdownMenu.Item>
          ))}
          {overflow.length > 0 ? (
            <DropdownMenu.Separator className="my-1 h-px bg-border" />
          ) : null}
          <DropdownMenu.Item asChild className={menuItemClass}>
            <Link href={allHref}>All products</Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function ProductsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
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

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = String(
      new FormData(event.currentTarget).get("search") ?? "",
    ).trim();
    updateState({ search: value });
  };

  const total = products.data?.count ?? 0;
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = products.data
    ? from + products.data.results.length - 1
    : 0;

  const visibleCategories = categories.data?.slice(0, CHIP_LIMIT) ?? [];
  const overflowCategories = categories.data?.slice(CHIP_LIMIT) ?? [];

  return (
    <div className="flex flex-col gap-6">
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
        <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">Filters</h2>
              <Link
                href="/products"
                className="text-sm font-medium text-primary hover:underline"
              >
                Clear All
              </Link>
            </div>

            <div
              role="group"
              aria-labelledby="filter-category"
              className="mt-4 flex flex-col gap-2 border-t pt-4"
            >
              <h3 id="filter-category" className="text-sm font-semibold">
                Category
              </h3>
              {categories.isPending ? (
                <div className="flex flex-col gap-2" aria-busy="true">
                  {Array.from({ length: 4 }, (_, index) => (
                    <div
                      key={index}
                      className="h-4 w-32 animate-pulse rounded bg-muted"
                    />
                  ))}
                  <span className="sr-only">Loading categories…</span>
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
            </div>

            <div
              role="radiogroup"
              aria-labelledby="filter-price"
              className="mt-4 flex flex-col gap-2 border-t pt-4"
            >
              <h3 id="filter-price" className="text-sm font-semibold">
                Price Range
              </h3>
              {priceOptions.map((option) => (
                <label
                  key={option.id}
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="radio"
                    name="price"
                    className="size-4 accent-primary"
                    checked={
                      minPrice === option.minPrice &&
                      maxPrice === option.maxPrice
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
            </div>

            <div
              role="group"
              aria-labelledby="filter-rating"
              className="mt-4 border-t pt-4"
            >
              <h3 id="filter-rating" className="text-sm font-semibold">
                Rating
              </h3>
              <p className="mt-2 text-xs text-muted-foreground">
                No ratings yet. Reviews are coming soon.
              </p>
            </div>

            <div
              role="group"
              aria-labelledby="filter-availability"
              className="mt-4 border-t pt-4"
            >
              <h3 id="filter-availability" className="text-sm font-semibold">
                Availability
              </h3>
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={inStock}
                  onChange={(event) =>
                    updateState({ inStock: event.target.checked })
                  }
                />
                In Stock Only
              </label>
            </div>
          </div>

          <div className="rounded-2xl bg-primary/10 p-4 ring-1 ring-primary/10">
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
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          <form
            role="search"
            aria-label="Search products"
            onSubmit={handleSearch}
            className="relative flex max-w-2xl items-center"
          >
            <Search
              className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              key={search}
              type="search"
              name="search"
              aria-label="Search products"
              defaultValue={search}
              placeholder="Search for products…"
              className="h-11 rounded-full bg-muted pl-10 pr-28"
            />
            <Button
              type="submit"
              size="sm"
              className="absolute right-1.5 rounded-full"
            >
              Search
            </Button>
          </form>

          {search ? (
            <p className="text-sm text-muted-foreground">
              Results for “{search}”
            </p>
          ) : null}

          <nav aria-label="Categories" className="flex flex-wrap gap-1.5">
            <CategoryChip
              href={productsHref({ ...state, category: "", page: 1 })}
              active={selectedSlugs.length === 0}
            >
              All
            </CategoryChip>
            {visibleCategories.map((item) => (
              <CategoryChip
                key={item.id}
                href={productsHref({
                  ...state,
                  category: item.slug,
                  page: 1,
                })}
                active={selectedSlugs.includes(item.slug)}
                icon={categoryImage(item.slug)}
              >
                {item.name}
              </CategoryChip>
            ))}
            <MoreCategoriesMenu
              href={(slug) =>
                productsHref({ ...state, category: slug, page: 1 })
              }
              overflow={overflowCategories}
              allHref={productsHref({ ...state, category: "", page: 1 })}
            />
          </nav>

          {seller ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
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

          <div className="flex flex-wrap items-center justify-between gap-3">
            {products.data && products.data.results.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                Showing {from}–{to} of {total} products
              </p>
            ) : null}
            <div className="ml-auto flex items-center gap-1 rounded-full border border-input bg-background pl-3 pr-1 focus-within:ring-3 focus-within:ring-ring/50">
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
              <span className="sr-only">Loading products…</span>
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
    </div>
  );
}
