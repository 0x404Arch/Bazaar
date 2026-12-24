import type { Metadata } from "next";
import { HomeView } from "@/features/products/components/home-view";

export const metadata: Metadata = {
  title: "Bazaar — Local Markets. Online.",
};

export default function Home() {
  return (
    <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
      <HomeView />
    </main>
  );
}
