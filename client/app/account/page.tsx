import type { Metadata } from "next";
import { AccountView } from "@/components/account-view";

export const metadata: Metadata = {
  title: "Account · Bazaar",
};

export default function AccountPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100svh-4rem)] w-full max-w-xl items-start justify-center px-4 py-12">
      <div className="w-full">
        <AccountView />
      </div>
    </main>
  );
}
