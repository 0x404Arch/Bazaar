"use client";

import { ChevronDown, LogOut, Package, Store, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { useLogout, useMe } from "@/features/auth/hooks";
import { Button } from "@/shared/components/ui/button";

const triggerClass =
  "flex items-center gap-1 rounded-full p-0.5 text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring";

const menuItemClass =
  "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-highlighted:bg-muted [&_svg]:size-4";

export function UserMenu() {
  const { data: user, isPending, isError, refetch } = useMe();
  const logout = useLogout();
  const router = useRouter();

  if (isPending) {
    return (
      <span
        aria-hidden="true"
        className="mx-1 size-9 animate-pulse rounded-full bg-muted"
      />
    );
  }

  if (isError) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Retry loading account"
        onClick={() => refetch()}
      >
        Try again
      </Button>
    );
  }

  if (!user) {
    return (
      <Link href="/login" aria-label="Log in" className={triggerClass}>
        <span
          aria-hidden="true"
          className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <UserRound className="size-5" />
        </span>
        <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
      </Link>
    );
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${user.username}`}
          className={triggerClass}
        >
          <span
            aria-hidden="true"
            className="flex size-9 items-center justify-center rounded-full bg-muted text-sm font-semibold uppercase"
          >
            {user.username.charAt(0)}
          </span>
          <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-48 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md outline-none"
        >
          <DropdownMenu.Label className="px-2 py-1.5 text-xs text-muted-foreground">
            Signed in as {user.username}
          </DropdownMenu.Label>
          <DropdownMenu.Item asChild className={menuItemClass}>
            <Link href="/account">
              <UserRound aria-hidden="true" />
              Account
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItemClass}>
            <Link href="/orders">
              <Package aria-hidden="true" />
              My orders
            </Link>
          </DropdownMenu.Item>
          {user.is_seller ? (
            <DropdownMenu.Item asChild className={menuItemClass}>
              <Link href="/seller/products">
                <Store aria-hidden="true" />
                My products
              </Link>
            </DropdownMenu.Item>
          ) : null}
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item
            className={menuItemClass}
            onSelect={() =>
              logout.mutate(undefined, {
                onSuccess: () => router.replace("/"),
              })
            }
          >
            <LogOut aria-hidden="true" />
            Log out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
