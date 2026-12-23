import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";

describe("Button", () => {
  it("renders an accessible button with its label", () => {
    render(<Button>Add to cart</Button>);

    const button = screen.getByRole("button", { name: "Add to cart" });
    expect(button).toBeInTheDocument();
  });
});
