"use client";

import { BadgeCheck, Store, UserRound } from "lucide-react";
import Link from "next/link";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useMe } from "@/features/auth/hooks";

const steps = [
  {
    icon: UserRound,
    title: "Create a buyer account",
    body: "Every account can shop right away. One account can also sell.",
  },
  {
    icon: BadgeCheck,
    title: "An admin enables seller access",
    body: "Ask an admin to tick seller access for your account. This usually happens when local seller onboarding is open.",
  },
  {
    icon: Store,
    title: "Start listing products",
    body: "Once approved, manage products, prices, images and stock from your seller dashboard.",
  },
];

export function BecomeSellerView() {
  const { data: user, isPending, isError, refetch } = useMe();

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-3xl bg-linear-to-br from-primary/10 via-background to-primary/5 p-6 ring-1 ring-primary/10 sm:p-8">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Become a Seller
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Sell your products to buyers in your community on Bazaar. Sellers are
          onboarded by an admin so buyers can trust every listing.
        </p>
      </div>

      {isPending ? (
        <Card aria-busy="true">
          <CardHeader>
            <div className="h-6 w-48 animate-pulse rounded bg-muted" />
            <div className="h-4 w-64 animate-pulse rounded bg-muted" />
          </CardHeader>
          <CardContent>
            <span role="status" className="sr-only">
              Checking your account…
            </span>
          </CardContent>
        </Card>
      ) : isError ? (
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
            <Button variant="outline" onClick={() => refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : user?.is_seller ? (
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle asChild>
              <h2>You are already a seller</h2>
            </CardTitle>
            <CardDescription>
              Manage your listings from your seller products page.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/seller/products">Go to my products</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle asChild>
              <h2>How seller access works</h2>
            </CardTitle>
            <CardDescription>
              {user
                ? `You are signed in as ${user.username}. Ask an admin to enable seller access for your account.`
                : "Three simple steps to start selling."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <ol className="flex flex-col gap-4">
              {steps.map(({ icon: Icon, title, body }, index) => (
                <li key={title} className="flex gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">
                      {index + 1}. {title}
                    </p>
                    <p className="text-sm text-muted-foreground">{body}</p>
                  </div>
                </li>
              ))}
            </ol>

            {user ? null : (
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link href="/register">Create an account</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/login">Sign in</Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
