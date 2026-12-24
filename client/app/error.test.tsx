import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ErrorPage from "./error";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ErrorPage", () => {
  it("logs the error and retries when asked", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const error = new Error("boom");
    const retry = vi.fn();
    render(<ErrorPage error={error} retry={retry} />);

    expect(consoleError).toHaveBeenCalledWith(error);
    expect(
      screen.getByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
