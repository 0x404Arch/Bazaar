"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useShowBecomeSeller } from "@/features/auth/hooks";

/** "Become a Seller" link that hides itself for sellers and until the session is known. */
export function BecomeSellerLink({
  className,
  children = "Become a Seller",
}: {
  className?: string;
  children?: ReactNode;
}) {
  const show = useShowBecomeSeller();

  if (!show) {
    return null;
  }

  return (
    <Link href="/become-seller" className={className}>
      {children}
    </Link>
  );
}
