import type { Metadata } from "next";
import { AccountView } from "@/features/auth/components/account-view";

export const metadata: Metadata = {
  title: "Account · Bazaar",
};

export default function AccountPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-xl flex-1 items-start justify-center px-4 py-12 outline-none"
    >
      <div className="w-full">
        <AccountView />
      </div>
    </main>
  );
}
