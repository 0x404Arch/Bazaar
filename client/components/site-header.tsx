import { ChevronDown, Search, ShoppingBag, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { NavLinks, NavLinksWithPath } from "@/components/nav-links";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UserMenu } from "@/components/user-menu";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link
          href="/"
          aria-label="Bazaar home"
          className="flex shrink-0 items-center gap-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ShoppingBag
            className="size-7 text-primary"
            strokeWidth={2.25}
            aria-hidden="true"
          />
          <span className="text-xl font-bold tracking-tight">Bazaar</span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-6 lg:flex">
          <Suspense fallback={<NavLinks activePath={null} />}>
            <NavLinksWithPath />
          </Suspense>
          {/* Categories become a real menu in Phase 2. */}
          <span className="flex items-center gap-1 py-5 text-sm font-medium text-muted-foreground">
            Categories
            <ChevronDown className="size-4" aria-hidden="true" />
          </span>
          <Link
            href="/account"
            className="flex items-center py-5 text-sm font-medium transition-colors hover:text-primary"
          >
            Become a Seller
          </Link>
        </nav>

        <div className="relative ml-auto hidden w-full min-w-0 max-w-xs flex-1 items-center md:flex lg:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search products"
            placeholder="Search for products…"
            className="h-10 rounded-full bg-muted pl-9 pr-4"
          />
        </div>

        <div className="ml-auto flex items-center gap-1 md:ml-0">
          {/* Cart has no behaviour until Phase 3, so no badge is shown. */}
          <Button variant="ghost" size="icon-lg" aria-label="Cart">
            <ShoppingCart className="size-5" />
          </Button>
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
