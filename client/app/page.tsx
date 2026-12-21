import type { Metadata } from "next";
import { HomeView } from "@/components/home-view";

export const metadata: Metadata = {
  title: "Bazaar — Local Markets. Online.",
};

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <HomeView />
    </main>
  );
}
