"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { useLogout, useMe } from "@/features/auth/hooks";

export function AccountView() {
  const router = useRouter();
  const { data: user, isPending, isError, refetch } = useMe();
  const logout = useLogout();

  // The redirect is UX only; Django still rejects unauthenticated requests.
  // Check only the first settled session: a later null means a logout from
  // elsewhere (such as the header menu), which navigates home itself.
  const checkedInitialSession = useRef(false);
  useEffect(() => {
    if (isPending || checkedInitialSession.current) return;
    checkedInitialSession.current = true;
    if (user === null) {
      router.replace("/login");
    }
  }, [isPending, user, router]);

  if (isPending) {
    return (
      <Card aria-busy="true">
        <CardHeader>
          <h1 className="sr-only">Your account</h1>
          <div className="h-6 w-40 animate-pulse rounded bg-muted" />
          <div className="h-4 w-56 animate-pulse rounded bg-muted" />
        </CardHeader>
        <CardContent>
          <p role="status" className="sr-only">
            Loading your account…
          </p>
        </CardContent>
      </Card>
    );
  }

  if (isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle asChild>
            <h1>Could not load your account</h1>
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
    );
  }

  if (!user) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild className="text-xl">
          <h1 className="break-words">{user.username}</h1>
        </CardTitle>
        <CardDescription>{user.email}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>Buyer</Badge>
          {user.is_seller ? <Badge variant="secondary">Seller</Badge> : null}
          {user.is_staff ? <Badge variant="outline">Admin</Badge> : null}
        </div>

        {user.is_seller ? null : (
          <p className="text-sm text-muted-foreground">
            Sellers are onboarded by an admin. Once an admin enables seller
            access for your account, you can start listing products.
          </p>
        )}

        <div>
          <Button
            variant="outline"
            disabled={logout.isPending}
            onClick={() =>
              logout.mutate(undefined, {
                onSuccess: () => router.replace("/"),
              })
            }
          >
            {logout.isPending ? "Logging out…" : "Log out"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
