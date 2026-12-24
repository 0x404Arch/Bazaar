"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMe } from "@/features/auth/hooks";
import { cn } from "@/shared/lib/utils";

const sellerLinks = [
  { href: "/seller/products", label: "My products" },
  { href: "/seller/inventory", label: "Inventory" },
  { href: "/seller/orders", label: "Orders" },
];

/** Seller section links; hidden for non-sellers so the gate stays the only prompt. */
export function SellerNav() {
  const pathname = usePathname();
  const { data: user, isPending } = useMe();

  if (isPending) {
    return (
      <div
        aria-busy="true"
        className="flex flex-wrap items-center gap-2 rounded-2xl bg-card p-2 ring-1 ring-foreground/10"
      >
        {sellerLinks.map((link) => (
          <div
            key={link.href}
            className="h-8 w-24 animate-pulse rounded-lg bg-muted"
          />
        ))}
        <span role="status" className="sr-only">
          Loading seller tools…
        </span>
      </div>
    );
  }

  if (!user?.is_seller) {
    return null;
  }

  return (
    <nav
      aria-label="Seller tools"
      className="flex flex-wrap items-center gap-2 rounded-2xl bg-card p-2 ring-1 ring-foreground/10"
    >
      {sellerLinks.map((link) => {
        const isActive =
          pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring",
              isActive
                ? "bg-primary text-primary-foreground"
                : "text-foreground hover:bg-muted hover:text-primary",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
