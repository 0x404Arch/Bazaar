import { SellerNav } from "./_components/seller-nav";

export default function SellerLayout({ children }: LayoutProps<"/seller">) {
  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 pt-8 sm:px-6">
        <SellerNav />
      </div>
      {children}
    </>
  );
}
