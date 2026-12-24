import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import RootLayout from "./layout";

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "--font-sans" }),
}));
vi.mock("./globals.css", () => ({}));
vi.mock("./providers", () => ({
  Providers: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("./_components/site-header", () => ({ SiteHeader: () => null }));
vi.mock("./_components/site-footer", () => ({ SiteFooter: () => null }));

describe("RootLayout", () => {
  it("renders a skip link to the main content", () => {
    const html = renderToStaticMarkup(
      <RootLayout params={Promise.resolve({})}>
        <main id="main-content">Content</main>
      </RootLayout>,
    );

    expect(html).toContain('href="#main-content"');
    expect(html).toContain("Skip to content");
  });
});
