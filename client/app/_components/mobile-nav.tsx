"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Popover } from "radix-ui";
import { Suspense, useState } from "react";
import { useCategories } from "@/features/products/hooks";
import { useShowBecomeSeller } from "@/features/auth/hooks";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";

const linkClass =
  "flex items-center rounded-lg px-2 py-1.5 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring";

export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label="Menu"
          className="lg:hidden"
        >
          <Menu aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      {open ? (
        <Suspense fallback={null}>
          <MobileNavContent />
        </Suspense>
      ) : null}
    </Popover.Root>
  );
}

function MobileNavContent() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: categories, isPending, isError, refetch } = useCategories();
  const showBecomeSeller = useShowBecomeSeller();
  const homeActive = pathname === "/";
  const activeCategory =
    pathname === "/products" ? searchParams.get("category") : null;
  const allProductsActive = pathname === "/products" && activeCategory === null;

  return (
    <Popover.Portal>
      <Popover.Content
        align="end"
        sideOffset={8}
        collisionPadding={16}
        className="z-50 max-h-[calc(100dvh-5rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border bg-popover p-3 text-popover-foreground shadow-xl outline-none"
      >
        <Popover.Title className="sr-only">Menu</Popover.Title>
        <form
          role="search"
          action="/products"
          className="relative flex items-center md:hidden"
        >
          <Input
            type="search"
            name="search"
            aria-label="Search products"
            placeholder="Search for products…"
            className="h-10 rounded-full border-transparent bg-muted px-4 focus-visible:bg-background"
          />
          <button type="submit" className="sr-only">
            Search
          </button>
        </form>

        <nav aria-label="Mobile" className="mt-3 flex flex-col gap-1">
          <Popover.Close asChild>
            <Link
              href="/"
              aria-current={homeActive ? "page" : undefined}
              className={cn(linkClass, homeActive && "text-primary")}
            >
              Home
            </Link>
          </Popover.Close>
          {showBecomeSeller ? (
            <Popover.Close asChild>
              <Link href="/become-seller" className={linkClass}>
                Become a Seller
              </Link>
            </Popover.Close>
          ) : null}

          <p className="mt-2 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Categories
          </p>
          <Popover.Close asChild>
            <Link
              href="/products"
              aria-current={allProductsActive ? "page" : undefined}
              className={cn(linkClass, allProductsActive && "text-primary")}
            >
              All products
            </Link>
          </Popover.Close>
          {isPending ? (
            <p
              role="status"
              className="px-2 py-1.5 text-xs text-muted-foreground"
            >
              Loading categories…
            </p>
          ) : isError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5">
              <p className="text-xs text-destructive">
                Could not load categories.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => refetch()}
              >
                Try again
              </Button>
            </div>
          ) : (
            categories.map((category) => {
              const active = activeCategory === category.slug;
              return (
                <Popover.Close asChild key={category.id}>
                  <Link
                    href={`/products?category=${category.slug}`}
                    aria-current={active ? "page" : undefined}
                    className={cn(linkClass, active && "text-primary")}
                  >
                    {category.name}
                  </Link>
                </Popover.Close>
              );
            })
          )}
        </nav>
      </Popover.Content>
    </Popover.Portal>
  );
}
