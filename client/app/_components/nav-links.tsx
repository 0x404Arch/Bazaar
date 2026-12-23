"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/lib/utils";

const links = [{ href: "/", label: "Home" }];

/** Presentational nav links; activePath comes from the client leaf below. */
export function NavLinks({ activePath }: { activePath: string | null }) {
  return (
    <>
      {links.map((link) => {
        const isActive = activePath === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "relative flex items-center self-stretch py-5 text-sm font-medium transition-colors hover:text-primary",
              isActive ? "text-primary" : "text-foreground",
            )}
          >
            {link.label}
            {isActive ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary"
              />
            ) : null}
          </Link>
        );
      })}
    </>
  );
}

export function NavLinksWithPath() {
  const pathname = usePathname();
  return <NavLinks activePath={pathname} />;
}
