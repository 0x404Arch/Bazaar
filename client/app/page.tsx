import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex min-h-[calc(100svh-4rem)] flex-col items-center justify-center gap-4 px-4">
      <h1 className="text-2xl font-semibold">Bazaar</h1>
      <p className="text-muted-foreground">Local marketplace — coming soon.</p>
      <Button asChild>
        <Link href="/register">Get started</Link>
      </Button>
    </main>
  );
}
