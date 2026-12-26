"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useMe } from "@/features/auth/hooks";
import type { StaffPermission } from "@/features/auth/types";

/**
 * Shows seller tools to the seller and to vendor staff holding the required
 * permission; the API enforces the same rules.
 */
export function SellerGate({
  children,
  requires,
}: {
  children: ReactNode;
  requires?: StaffPermission;
}) {
  const me = useMe();

  if (me.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <div className="h-20 animate-pulse rounded-xl bg-muted" />
        <div className="h-20 animate-pulse rounded-xl bg-muted" />
        <span role="status" className="sr-only">
          Loading your seller account…
        </span>
      </div>
    );
  }

  if (me.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2>Could not load your account</h2>
          </CardTitle>
          <CardDescription>
            Check your connection and try again.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => me.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!me.data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2>Sign in to use seller tools</h2>
          </CardTitle>
          <CardDescription>
            Seller tools are available to signed-in sellers.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/register">Create an account</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const permissions = me.data.staff_permissions;
  const allowed =
    me.data.is_seller ||
    (requires !== undefined && permissions.includes(requires));

  if (allowed) {
    return <>{children}</>;
  }

  if (permissions.length > 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h2>You don&apos;t have access to this section</h2>
          </CardTitle>
          <CardDescription>
            Your vendor staff account does not include this permission. Ask
            the vendor who added you to update your permissions.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild>
          <h2>Only sellers can use seller tools</h2>
        </CardTitle>
        <CardDescription>
          Your account is set up as a buyer. An admin enables seller access
          for people who want to sell on Bazaar.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant="outline">
          <Link href="/become-seller">How to become a seller</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
