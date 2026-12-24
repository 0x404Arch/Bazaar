import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Contact · Bazaar",
};

export default function ContactPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-10 outline-none sm:px-6"
    >
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Contact</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        A contact form is not available yet. In the meantime:
      </p>
      <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
        <li>
          Sellers can reach the Bazaar admin who onboarded their store, or
          apply through the{" "}
          <Link
            href="/become-seller"
            className="text-primary hover:underline"
          >
            Become a Seller
          </Link>{" "}
          page.
        </li>
        <li>
          For help with shopping, see the{" "}
          <Link href="/help" className="text-primary hover:underline">
            Help
          </Link>{" "}
          page.
        </li>
      </ul>
    </main>
  );
}
