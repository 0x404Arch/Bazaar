import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "About Us · Bazaar",
};

export default function AboutPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-10 outline-none sm:px-6"
    >
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
        About Bazaar
      </h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Bazaar is a multi-vendor marketplace for local markets. We help local
        sellers bring their products online so buyers in the same community can
        discover and order from them.
      </p>
      <p className="text-sm leading-relaxed text-muted-foreground">
        One account can both buy and sell. Sellers are onboarded by the Bazaar
        admin, and every seller manages their own products, prices, images and
        stock.
      </p>
    </main>
  );
}
