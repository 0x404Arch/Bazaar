import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-semibold">Bazaar</h1>
      <p className="text-muted-foreground">Local marketplace — coming soon.</p>
      <Button>Get started</Button>
    </main>
  );
}
