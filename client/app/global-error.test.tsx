import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import GlobalError from "./global-error";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GlobalError", () => {
  it("logs the error and retries when asked", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const error = new Error("boom");
    const retry = vi.fn();
    render(<GlobalError error={error} retry={retry} />);

    expect(consoleError).toHaveBeenCalledWith(error);
    expect(
      screen.getByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
