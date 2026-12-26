"use client";

import { AtSign, Camera, Globe, Play, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useShowBecomeSeller } from "@/features/auth/hooks";

const footerLinks = [
  { href: "/about", label: "About Us" },
  { href: "/become-seller", label: "Sell on Bazaar" },
  { href: "/help", label: "Help" },
  { href: "/contact", label: "Contact" },
];

// Social links are not live yet, so the circles are decorative only.
const socialIcons = [Globe, Camera, Play, AtSign];

export function SiteFooter() {
  const showBecomeSeller = useShowBecomeSeller();
  const links = showBecomeSeller
    ? footerLinks
    : footerLinks.filter((link) => link.href !== "/become-seller");

  return (
    <footer className="mt-auto border-t bg-background">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <Link
          href="/"
          aria-label="Bazaar — Local Markets. Online."
          className="flex w-fit items-center gap-3 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ShoppingBag
              className="size-5"
              strokeWidth={2.25}
              aria-hidden="true"
            />
          </span>
          <span className="flex flex-col">
            <span className="text-lg font-bold leading-tight tracking-tight">
              Bazaar
            </span>
            <span className="text-xs text-muted-foreground">
              Local Markets. Online.
            </span>
          </span>
        </Link>

        <nav aria-label="Footer">
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            {links.map((link, index) => (
              <li key={link.href} className="flex items-center gap-3">
                {index > 0 ? (
                  <span aria-hidden="true" className="text-border">
                    |
                  </span>
                ) : null}
                <Link
                  href={link.href}
                  className="transition-colors hover:text-primary"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6 lg:flex-col lg:items-end lg:gap-2">
          <div aria-hidden="true" className="flex items-center gap-2">
            {socialIcons.map((Icon, index) => (
              <span
                key={index}
                className="flex size-8 items-center justify-center rounded-full bg-muted text-muted-foreground"
              >
                <Icon className="size-4" />
              </span>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            © 2026 Bazaar. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
