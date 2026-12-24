"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { useCategories } from "@/features/products/hooks";
import { Button } from "@/shared/components/ui/button";

const menuItemClass =
  "flex cursor-pointer items-center rounded-md px-2 py-1.5 text-sm outline-none data-highlighted:bg-muted";

export function CategoriesMenu() {
  const { data: categories, isPending, isError, refetch } = useCategories();

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="flex items-center gap-1 self-stretch py-5 text-sm font-medium transition-colors outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring"
        >
          Categories
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          className="z-50 min-w-48 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md outline-none"
        >
          <DropdownMenu.Item asChild className={menuItemClass}>
            <Link href="/products">All products</Link>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          {isPending ? (
            <DropdownMenu.Label className="px-2 py-1.5 text-xs text-muted-foreground">
              Loading categories…
            </DropdownMenu.Label>
          ) : null}
          {isError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5">
              <p className="text-xs text-destructive">
                Could not load categories.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => refetch()}
              >
                Try again
              </Button>
            </div>
          ) : null}
          {categories?.map((category) => (
            <DropdownMenu.Item
              key={category.id}
              asChild
              className={menuItemClass}
            >
              <Link href={`/products?category=${category.slug}`}>
                {category.name}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
