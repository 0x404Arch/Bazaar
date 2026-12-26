import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SellerProductsView } from "./seller-products-view";
import type { User } from "@/features/auth/types";
import type { Category, Product } from "@/features/products/types";
import type { Paginated } from "@/shared/lib/api";
import { jsonResponse, mockAnonymousSession, mockFetch, noContentResponse, renderWithClient } from "@/test/utils";

vi.mock("next/navigation", () => ({
  usePathname: () => "/seller/products",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const seller: User = {
  id: 2,
  username: "FreshMart",
  email: "fresh@example.com",
  is_seller: true,
  is_staff: false,
  staff_permissions: [],
};

const buyer: User = { ...seller, is_seller: false };

const categories: Category[] = [
  { id: 1, name: "Fresh Produce", slug: "fresh-produce", product_count: 2 },
  { id: 4, name: "Home & Living", slug: "home-living", product_count: 1 },
];

const product: Product = {
  id: 7,
  name: "Fresh Apples",
  description: "Crisp apples from the farm",
  price: "120.00",
  stock: 10,
  is_low_stock: false,
  category: 1,
  category_name: "Fresh Produce",
  category_slug: "fresh-produce",
  seller: 2,
  seller_username: "FreshMart",
  image_url: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function page<T>(results: T[]): Paginated<T> {
  return { count: results.length, next: null, previous: null, results };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function fillProductForm() {
  fireEvent.change(screen.getByLabelText("Name"), {
    target: { value: "Ceramic Mug" },
  });
  fireEvent.change(screen.getByLabelText("Description"), {
    target: { value: "Hand painted" },
  });
  fireEvent.change(screen.getByLabelText("Price (₹)"), {
    target: { value: "299" },
  });
  fireEvent.change(screen.getByLabelText("Stock"), {
    target: { value: "5" },
  });
  fireEvent.change(screen.getByLabelText("Category"), {
    target: { value: "4" },
  });
}

describe("SellerProductsView", () => {
  it("shows a loading label in the category select while categories load", async () => {
    let release!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return pending;
      if (url === "/api/products/mine") return jsonResponse(page([]));
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(
      await screen.findByRole("option", { name: "Loading categories…" }),
    ).toBeInTheDocument();

    release(jsonResponse(page(categories)));
    expect(
      await screen.findByRole("option", { name: "Home & Living" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Choose a category" }),
    ).toBeInTheDocument();
  });

  it("prompts anonymous visitors to sign in", async () => {
    mockAnonymousSession();
    renderWithClient(<SellerProductsView />);

    expect(
      await screen.findByText("Sign in to use seller tools"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("explains to buyers that only sellers can list products", async () => {
    mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(buyer) : undefined,
    );
    renderWithClient(<SellerProductsView />);

    expect(
      await screen.findByText("Only sellers can use seller tools"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "How to become a seller" }),
    ).toHaveAttribute("href", "/become-seller");
    expect(
      screen.queryByRole("button", { name: "Publish product" }),
    ).not.toBeInTheDocument();
  });

  it("lets vendor staff with manage_products see and edit products", async () => {
    const staff: User = {
      ...buyer,
      staff_permissions: ["manage_products"],
    };
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(staff);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") return jsonResponse(page([product]));
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Edit Fresh Apples" }),
    ).toBeInTheDocument();
  });

  it("explains to vendor staff without manage_products that they lack access", async () => {
    const staff: User = {
      ...buyer,
      staff_permissions: ["manage_orders"],
    };
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(staff) : undefined,
    );
    renderWithClient(<SellerProductsView />);

    expect(
      await screen.findByText("You don't have access to this section"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "How to become a seller" }),
    ).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => url === "/api/products/mine"),
    ).toBe(false);
  });

  it("lists the seller's products and edits one with PATCH", async () => {
    let patched = false;
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") {
        return jsonResponse(
          page([
            {
              ...product,
              name: patched ? "Green Apples" : "Fresh Apples",
            },
          ]),
        );
      }
      if (url === "/api/products/7" && init?.method === "PATCH") {
        patched = true;
        return jsonResponse({ ...product, name: "Green Apples" });
      }
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit Fresh Apples" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Fresh Apples");
    expect(screen.getByLabelText("Price (₹)")).toHaveValue(120);
    expect(screen.queryByLabelText("Stock")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Category")).toHaveValue("1");
    expect(
      screen.queryByRole("checkbox", { name: "Remove current image" }),
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Green Apples" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) => url === "/api/products/7" && init?.method === "PATCH",
      );
      expect(call).toBeDefined();
      const body = JSON.parse(call?.[1]?.body as string) as Record<
        string,
        unknown
      >;
      expect(body).toEqual({
        name: "Green Apples",
        description: "Crisp apples from the farm",
        price: "120.00",
        category: "1",
      });
      expect(body).not.toHaveProperty("stock");
      expect(body).not.toHaveProperty("image");
      expect((call?.[1]?.headers as Headers).get("Content-Type")).toBe(
        "application/json",
      );
    });

    expect(await screen.findByText("Green Apples")).toBeInTheDocument();
  });

  it("creates a product with multipart FormData and resets the form", async () => {
    let mineCalls = 0;
    const created: Product = {
      ...product,
      id: 8,
      name: "Ceramic Mug",
      description: "Hand painted",
      price: "299.00",
      stock: 5,
      category: 4,
      category_name: "Home & Living",
      category_slug: "home-living",
    };
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") {
        mineCalls += 1;
        return jsonResponse(page(mineCalls === 1 ? [] : [created]));
      }
      if (url === "/api/products" && init?.method === "POST") {
        return jsonResponse(created, 201);
      }
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(
      await screen.findByText(/have not listed any products/i),
    ).toBeInTheDocument();
    await screen.findByRole("option", { name: "Home & Living" });

    fillProductForm();
    const file = new File(["bytes"], "mug.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Image"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Publish product" }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) => url === "/api/products" && init?.method === "POST",
      );
      expect(call).toBeDefined();
      const body = call?.[1]?.body as FormData;
      expect(body).toBeInstanceOf(FormData);
      expect(body.get("name")).toBe("Ceramic Mug");
      expect(body.get("description")).toBe("Hand painted");
      expect(body.get("price")).toBe("299");
      expect(body.get("stock")).toBe("5");
      expect(body.get("category")).toBe("4");
      expect(body.get("image")).toBe(file);
      expect((call?.[1]?.headers as Headers).get("Content-Type")).toBeNull();
    });

    expect(await screen.findByText("Ceramic Mug")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(mineCalls).toBeGreaterThanOrEqual(2);
  });

  it("shows field errors returned by the API", async () => {
    mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") return jsonResponse(page([product]));
      if (url === "/api/products" && init?.method === "POST") {
        return jsonResponse(
          { price: ["Ensure this value is greater than or equal to 0."] },
          400,
        );
      }
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    await screen.findByRole("option", { name: "Home & Living" });

    fillProductForm();
    fireEvent.click(screen.getByRole("button", { name: "Publish product" }));

    expect(
      await screen.findByText(
        "Ensure this value is greater than or equal to 0.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Price (₹)")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("deletes a product after confirmation", async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    let mineCalls = 0;
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") {
        mineCalls += 1;
        return jsonResponse(page(mineCalls === 1 ? [product] : []));
      }
      if (url === "/api/products/7" && init?.method === "DELETE") {
        return noContentResponse();
      }
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Delete Fresh Apples" }),
    );

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Fresh Apples"));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => url === "/api/products/7" && init?.method === "DELETE",
        ),
      ).toBe(true),
    );
    expect(
      await screen.findByText(/have not listed any products/i),
    ).toBeInTheDocument();
  });

  it("pages through the seller's products", async () => {
    const secondProduct: Product = {
      ...product,
      id: 8,
      name: "Ceramic Mug",
    };
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") {
        return jsonResponse({
          count: 2,
          next: "http://example.test/api/products/mine/?page=2",
          previous: null,
          results: [product],
        });
      }
      if (url === "/api/products/mine?page=2") {
        return jsonResponse({
          count: 2,
          next: null,
          previous: "http://example.test/api/products/mine/",
          results: [secondProduct],
        });
      }
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    const firstNav = screen.getByRole("navigation", { name: "Pagination" });
    expect(within(firstNav).getByText("Page 1")).toBeInTheDocument();
    expect(
      within(firstNav).getByRole("button", { name: "Previous" }),
    ).toBeDisabled();
    const next = within(firstNav).getByRole("button", { name: "Next" });
    expect(next).toBeEnabled();

    fireEvent.click(next);

    expect(await screen.findByText("Ceramic Mug")).toBeInTheDocument();
    const secondNav = screen.getByRole("navigation", { name: "Pagination" });
    expect(within(secondNav).getByText("Page 2")).toBeInTheDocument();
    expect(
      within(secondNav).getByRole("button", { name: "Next" }),
    ).toBeDisabled();
    const previous = within(secondNav).getByRole("button", {
      name: "Previous",
    });
    expect(previous).toBeEnabled();

    fireEvent.click(previous);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      "/api/products/mine?page=2",
    );
  });

  it("offers a way back when the requested page does not exist", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") {
        return jsonResponse({
          count: 21,
          next: "http://example.test/api/products/mine/?page=2",
          previous: null,
          results: [product],
        });
      }
      if (url === "/api/products/mine?page=2") {
        return jsonResponse({ detail: "Invalid page." }, 404);
      }
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(
      await screen.findByText("No products on this page"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Could not load your products"),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to page 1" }));

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    expect(screen.getByText("Page 1")).toBeInTheDocument();
  });

  it("moves to the previous page after deleting the last product on a page", async () => {
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    const secondProduct: Product = {
      ...product,
      id: 9,
      name: "Market Bananas",
    };
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") {
        return jsonResponse({
          count: 21,
          next: "http://example.test/api/products/mine/?page=2",
          previous: null,
          results: [product],
        });
      }
      if (url === "/api/products/mine?page=2") {
        return jsonResponse({
          count: 21,
          next: null,
          previous: "http://example.test/api/products/mine/",
          results: [secondProduct],
        });
      }
      if (url === "/api/products/9" && init?.method === "DELETE") {
        return noContentResponse();
      }
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Market Bananas")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Delete Market Bananas" }),
    );

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    expect(screen.getByText("Page 1")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          url === "/api/products/9" && init?.method === "DELETE",
      ),
    ).toBe(true);
  });

  it("removes the current image when the checkbox is ticked", async () => {
    const withImage: Product = {
      ...product,
      image_url: "/media/products/apples.jpg",
    };
    let cleared = false;
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") {
        return jsonResponse(
          page([
            cleared ? { ...withImage, image_url: null } : withImage,
          ]),
        );
      }
      if (url === "/api/products/7" && init?.method === "PATCH") {
        cleared = true;
        return jsonResponse({ ...withImage, image_url: null });
      }
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit Fresh Apples" }));
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Remove current image" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) => url === "/api/products/7" && init?.method === "PATCH",
      );
      expect(call).toBeDefined();
      const body = JSON.parse(call?.[1]?.body as string) as Record<
        string,
        unknown
      >;
      expect(body.image).toBeNull();
      expect(body.name).toBe("Fresh Apples");
      expect((call?.[1]?.headers as Headers).get("Content-Type")).toBe(
        "application/json",
      );
    });
  });

  it("sends a newly chosen image as multipart even when removal is ticked", async () => {
    const withImage: Product = {
      ...product,
      image_url: "/media/products/apples.jpg",
    };
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/categories") return jsonResponse(page(categories));
      if (url === "/api/products/mine") return jsonResponse(page([withImage]));
      if (url === "/api/products/7" && init?.method === "PATCH") {
        return jsonResponse(withImage);
      }
      return undefined;
    });
    renderWithClient(<SellerProductsView />);

    expect(await screen.findByText("Fresh Apples")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit Fresh Apples" }));

    const checkbox = screen.getByRole("checkbox", {
      name: "Remove current image",
    });
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();

    const file = new File(["bytes"], "new-apples.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Image"), {
      target: { files: [file] },
    });
    expect(checkbox).not.toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url, init]) => url === "/api/products/7" && init?.method === "PATCH",
      );
      expect(call).toBeDefined();
      const body = call?.[1]?.body as FormData;
      expect(body).toBeInstanceOf(FormData);
      expect(body.get("name")).toBe("Fresh Apples");
      expect(body.get("image")).toBe(file);
      expect(body.get("stock")).toBeNull();
      expect((call?.[1]?.headers as Headers).get("Content-Type")).toBeNull();
    });
  });
});
