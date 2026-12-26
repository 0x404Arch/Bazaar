"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMe } from "@/features/auth/hooks";
import type { StaffPermission, User } from "@/features/auth/types";
import { cn } from "@/shared/lib/utils";

type SellerLink = {
  href: string;
  label: string;
  /** "owner" links are seller-only; otherwise the vendor staff permission needed. */
  access: "owner" | StaffPermission;
};

const sellerLinks: SellerLink[] = [
  { href: "/seller/overview", label: "Overall", access: "owner" },
  { href: "/seller/products", label: "My products", access: "manage_products" },
  { href: "/seller/inventory", label: "Inventory", access: "manage_products" },
  { href: "/seller/orders", label: "Orders", access: "manage_orders" },
  { href: "/seller/staff", label: "My Staff", access: "owner" },
];

function visibleLinks(user: User): SellerLink[] {
  if (user.is_seller) {
    return sellerLinks;
  }
  if (user.staff_permissions.length === 0) {
    return [];
  }
  return sellerLinks.filter(
    (link) =>
      link.access !== "owner" && user.staff_permissions.includes(link.access),
  );
}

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

  const links = user ? visibleLinks(user) : [];
  if (links.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label="Seller tools"
      className="flex flex-wrap items-center gap-2 rounded-2xl bg-card p-2 ring-1 ring-foreground/10"
    >
      {links.map((link) => {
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
