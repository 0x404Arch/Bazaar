import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "@/components/site-footer";

describe("SiteFooter", () => {
  it("renders the brand, honest links and copyright", () => {
    render(<SiteFooter />);

    const footer = screen.getByRole("contentinfo");
    expect(footer).toBeInTheDocument();

    expect(
      screen.getByRole("link", {
        name: "Bazaar — Local Markets. Online.",
      }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByText("Local Markets. Online.")).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Footer" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "About Us" })).toHaveAttribute(
      "href",
      "/about",
    );
    expect(screen.getByRole("link", { name: "Sell on Bazaar" })).toHaveAttribute(
      "href",
      "/become-seller",
    );
    expect(screen.getByRole("link", { name: "Help" })).toHaveAttribute(
      "href",
      "/help",
    );
    expect(screen.getByRole("link", { name: "Contact" })).toHaveAttribute(
      "href",
      "/contact",
    );

    expect(
      screen.getByText("© 2026 Bazaar. All rights reserved."),
    ).toBeInTheDocument();

    // Social circles are decorative: only the brand and four footer links navigate.
    expect(screen.getAllByRole("link")).toHaveLength(5);
  });
});
