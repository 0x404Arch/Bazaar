import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Help · Bazaar",
};

export default function HelpPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Help</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Quick answers for shopping and selling on Bazaar.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">How do I shop?</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Browse{" "}
          <Link href="/products" className="text-primary hover:underline">
            products
          </Link>{" "}
          from local sellers, filter by category, price or availability, and
          open a product to see its details.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">How do I start selling?</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Sellers are onboarded by the Bazaar admin. Learn more on the{" "}
          <Link
            href="/become-seller"
            className="text-primary hover:underline"
          >
            Become a Seller
          </Link>{" "}
          page.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">
          What about the cart and checkout?
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          The cart and checkout are coming soon. Until then, product pages and
          the Add to Cart button are previews only.
        </p>
      </div>
    </main>
  );
}
