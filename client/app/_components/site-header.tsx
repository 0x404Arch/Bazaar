import { Search, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { CartButton } from "@/features/cart/components/cart-button";
import { CategoriesMenu } from "@/features/products/components/categories-menu";
import { NavLinks, NavLinksWithPath } from "./nav-links";
import { Input } from "@/shared/components/ui/input";
import { UserMenu } from "@/features/auth/components/user-menu";
import { MobileNav } from "./mobile-nav";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-4 px-4 sm:px-6 lg:gap-6">
        <Link
          href="/"
          aria-label="Bazaar home"
          className="flex shrink-0 items-center gap-2.5 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm shadow-primary/25">
            <ShoppingBag
              className="size-5"
              strokeWidth={2.25}
              aria-hidden="true"
            />
          </span>
          <span className="text-xl font-bold tracking-tight">Bazaar</span>
        </Link>

        <nav
          aria-label="Main"
          className="hidden items-center gap-6 lg:flex xl:gap-7"
        >
          <Suspense fallback={<NavLinks activePath={null} />}>
            <NavLinksWithPath />
          </Suspense>
          <CategoriesMenu />
          <Link
            href="/become-seller"
            className="flex items-center self-stretch py-5 text-sm font-medium transition-colors hover:text-primary"
          >
            Become a Seller
          </Link>
        </nav>

        {/* Native GET form: works without client JS and lands on /products?search=… */}
        <form
          action="/products"
          role="search"
          className="relative ml-auto hidden w-full min-w-0 max-w-sm flex-1 items-center md:flex xl:max-w-lg"
        >
          <Search
            className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            name="search"
            aria-label="Search products"
            placeholder="Search for products…"
            className="h-10 rounded-full border-transparent bg-muted pl-9 pr-4 focus-visible:bg-background"
          />
          <button type="submit" className="sr-only">
            Search
          </button>
        </form>

        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <CartButton />
          <UserMenu />
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
