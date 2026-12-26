import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SellerStaffView } from "./seller-staff-view";
import type { User } from "@/features/auth/types";
import type { Paginated } from "@/shared/lib/api";
import type { VendorStaff } from "../types";
import {
  jsonResponse,
  mockFetch,
  noContentResponse,
  renderWithClient,
} from "@/test/utils";

const seller: User = {
  id: 2,
  username: "FreshMart",
  email: "fresh@example.com",
  is_seller: true,
  is_staff: false,
  staff_permissions: [],
};

const buyer: User = {
  ...seller,
  id: 1,
  username: "alice",
  is_seller: false,
};

const staffUser: User = {
  ...buyer,
  id: 3,
  username: "helper",
  staff_permissions: ["manage_products"],
};

const member: VendorStaff = {
  id: 1,
  username: "staffuser",
  permissions: ["manage_products", "manage_orders"],
  created_at: "2026-12-26T05:42:00Z",
};

const secondMember: VendorStaff = {
  id: 2,
  username: "ordershelper",
  permissions: ["manage_orders"],
  created_at: "2026-12-26T06:00:00Z",
};

function page<T>(results: T[]): Paginated<T> {
  return { count: results.length, next: null, previous: null, results };
}

function rowFor(username: string): HTMLElement {
  const row = screen.getByText(username).closest("li");
  if (!row) {
    throw new Error(`No row for ${username}`);
  }
  return row;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SellerStaffView", () => {
  it("shows a loading skeleton while staff load", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff") {
        return new Promise<Response>(() => {});
      }
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    expect(await screen.findByText("Loading staff…")).toBeInTheDocument();
  });

  it("offers a retry when loading staff fails", async () => {
    let attempts = 0;
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff") {
        attempts += 1;
        return attempts === 1
          ? jsonResponse({ detail: "boom" }, 500)
          : jsonResponse(page([member]));
      }
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    expect(
      await screen.findByText("Could not load your staff"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("staffuser")).toBeInTheDocument();
  });

  it("shows an empty state with the add form", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff") return jsonResponse(page([]));
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    expect(
      await screen.findByText(/haven’t added any staff yet|haven't added any staff yet/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Add staff" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add staff" })).toBeInTheDocument();
  });

  it("lists staff with permission badges and controls", async () => {
    mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff") {
        return jsonResponse(page([member, secondMember]));
      }
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    expect(await screen.findByText("staffuser")).toBeInTheDocument();
    const first = rowFor("staffuser");
    expect(within(first).getByText("Manage products")).toBeInTheDocument();
    expect(within(first).getByText("Manage orders")).toBeInTheDocument();
    expect(
      within(first).getByRole("button", { name: "Edit permissions" }),
    ).toBeInTheDocument();
    expect(
      within(first).getByRole("button", { name: "Remove" }),
    ).toBeInTheDocument();

    const second = rowFor("ordershelper");
    expect(
      within(second).queryByText("Manage products"),
    ).not.toBeInTheDocument();
    expect(within(second).getByText("Manage orders")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("adds staff, resets the form and refetches the list", async () => {
    let created = false;
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff" && init?.method === "POST") {
        created = true;
        return jsonResponse(member, 201);
      }
      if (url === "/api/seller/staff") {
        return jsonResponse(page(created ? [member] : []));
      }
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    expect(
      await screen.findByText(/haven['’]t added any staff yet/i),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: " staffuser " },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Manage products" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Manage orders" }));
    fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

    await waitFor(() => {
      const post = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/seller/staff" && init?.method === "POST",
      );
      expect(post).toBeDefined();
      expect(JSON.parse(post?.[1]?.body as string)).toEqual({
        username: "staffuser",
        permissions: ["manage_products", "manage_orders"],
      });
      expect((post?.[1]?.headers as Headers).get("Content-Type")).toBe(
        "application/json",
      );
    });

    expect(await screen.findByText("staffuser")).toBeInTheDocument();
    expect(screen.getByLabelText("Username")).toHaveValue("");
    expect(
      screen.getByRole("checkbox", { name: "Manage products" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Manage orders" }),
    ).not.toBeChecked();
  });

  it("maps DRF field errors to the add form", async () => {
    mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff" && init?.method === "POST") {
        return jsonResponse(
          {
            username: ["This account is already staff."],
            permissions: ["Choose at least one permission."],
          },
          400,
        );
      }
      if (url === "/api/seller/staff") return jsonResponse(page([]));
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    await screen.findByLabelText("Username");
    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: "staffuser" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Manage products" }));
    fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

    expect(
      await screen.findByText("This account is already staff."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Choose at least one permission."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Username")).toHaveValue("staffuser");
    expect(screen.getByLabelText("Username")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("validates username and permissions before posting", async () => {
    const fetchMock = mockFetch((url) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff") return jsonResponse(page([]));
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    await screen.findByLabelText("Username");
    fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

    expect(
      await screen.findByText("Username is required."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Choose at least one permission."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: "staffuser" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add staff" }));

    await waitFor(() =>
      expect(screen.queryByText("Username is required.")).not.toBeInTheDocument(),
    );
    expect(
      screen.getByText("Choose at least one permission."),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          url === "/api/seller/staff" && init?.method === "POST",
      ),
    ).toBe(false);
  });

  it("updates staff permissions with PATCH", async () => {
    let members = [member];
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff/1" && init?.method === "PATCH") {
        const body = JSON.parse(init.body as string) as {
          permissions: VendorStaff["permissions"];
        };
        const updated = { ...member, permissions: body.permissions };
        members = [updated];
        return jsonResponse(updated);
      }
      if (url === "/api/seller/staff") return jsonResponse(page(members));
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    await screen.findByText("staffuser");
    const row = rowFor("staffuser");
    fireEvent.click(
      within(row).getByRole("button", { name: "Edit permissions" }),
    );

    const productsBox = within(row).getByRole("checkbox", {
      name: "Manage products",
    });
    const ordersBox = within(row).getByRole("checkbox", {
      name: "Manage orders",
    });
    expect(productsBox).toBeChecked();
    expect(ordersBox).toBeChecked();

    fireEvent.click(productsBox);
    fireEvent.click(within(row).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      const patch = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/seller/staff/1" && init?.method === "PATCH",
      );
      expect(patch).toBeDefined();
      expect(JSON.parse(patch?.[1]?.body as string)).toEqual({
        permissions: ["manage_orders"],
      });
    });

    await waitFor(() => {
      const updatedRow = rowFor("staffuser");
      expect(
        within(updatedRow).queryByText("Manage products"),
      ).not.toBeInTheDocument();
      expect(
        within(updatedRow).getByText("Manage orders"),
      ).toBeInTheDocument();
    });
    expect(
      within(rowFor("staffuser")).queryByRole("checkbox"),
    ).not.toBeInTheDocument();
  });

  it("removes staff with DELETE and refetches the list", async () => {
    let members = [member];
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff/1" && init?.method === "DELETE") {
        members = [];
        return noContentResponse();
      }
      if (url === "/api/seller/staff") return jsonResponse(page(members));
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    await screen.findByText("staffuser");
    fireEvent.click(
      within(rowFor("staffuser")).getByRole("button", { name: "Remove" }),
    );

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            url === "/api/seller/staff/1" && init?.method === "DELETE",
        ),
      ).toBe(true),
    );
    expect(
      await screen.findByText(/haven['’]t added any staff yet/i),
    ).toBeInTheDocument();
    expect(screen.queryByText("staffuser")).not.toBeInTheDocument();
  });

  it("disables the add form while the request is pending", async () => {
    let release!: (response: Response) => void;
    const gate = new Promise<Response>((resolve) => {
      release = resolve;
    });
    let created = false;
    const fetchMock = mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff" && init?.method === "POST") {
        return gate;
      }
      if (url === "/api/seller/staff") {
        return jsonResponse(page(created ? [member] : []));
      }
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    await screen.findByLabelText("Username");
    fireEvent.change(screen.getByLabelText("Username"), {
      target: { value: "staffuser" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Manage products" }));

    const submit = screen.getByRole("button", { name: "Add staff" });
    fireEvent.click(submit);
    fireEvent.click(submit);

    const pending = await screen.findByRole("button", { name: "Adding…" });
    expect(pending).toBeDisabled();
    expect(screen.getByLabelText("Username")).toBeDisabled();
    expect(
      screen.getByRole("checkbox", { name: "Manage products" }),
    ).toBeDisabled();
    expect(
      fetchMock.mock.calls.filter(
        ([url, init]) =>
          url === "/api/seller/staff" && init?.method === "POST",
      ),
    ).toHaveLength(1);

    created = true;
    release(jsonResponse(member, 201));
    expect(await screen.findByText("staffuser")).toBeInTheDocument();
  });

  it("disables row controls while saving permissions", async () => {
    let release!: (response: Response) => void;
    const gate = new Promise<Response>((resolve) => {
      release = resolve;
    });
    mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff/1" && init?.method === "PATCH") {
        return gate;
      }
      if (url === "/api/seller/staff") return jsonResponse(page([member]));
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    await screen.findByText("staffuser");
    const row = rowFor("staffuser");
    fireEvent.click(
      within(row).getByRole("button", { name: "Edit permissions" }),
    );
    fireEvent.click(within(row).getByRole("button", { name: "Save changes" }));

    const saving = await within(row).findByRole("button", { name: "Saving…" });
    expect(saving).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Remove" })).toBeDisabled();

    release(jsonResponse(member));
    await waitFor(() =>
      expect(
        within(rowFor("staffuser")).queryByRole("button", { name: "Saving…" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("disables the row while removing staff", async () => {
    let release!: (response: Response) => void;
    const gate = new Promise<Response>((resolve) => {
      release = resolve;
    });
    let removed = false;
    mockFetch((url, init) => {
      if (url === "/api/auth/me") return jsonResponse(seller);
      if (url === "/api/seller/staff/1" && init?.method === "DELETE") {
        removed = true;
        return gate;
      }
      if (url === "/api/seller/staff") {
        return jsonResponse(page(removed ? [] : [member]));
      }
      return undefined;
    });
    renderWithClient(<SellerStaffView />);

    await screen.findByText("staffuser");
    const row = rowFor("staffuser");
    fireEvent.click(within(row).getByRole("button", { name: "Remove" }));

    const removing = await within(row).findByRole("button", {
      name: "Removing…",
    });
    expect(removing).toBeDisabled();
    expect(
      within(row).getByRole("button", { name: "Edit permissions" }),
    ).toBeDisabled();

    release(noContentResponse());
    expect(
      await screen.findByText(/haven['’]t added any staff yet/i),
    ).toBeInTheDocument();
  });

  it("does not show staff management to buyers", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(buyer) : undefined,
    );
    renderWithClient(<SellerStaffView />);

    expect(
      await screen.findByText("Only sellers can use seller tools"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Add staff" }),
    ).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain(
      "/api/seller/staff",
    );
  });

  it("does not show staff management to vendor staff", async () => {
    const fetchMock = mockFetch((url) =>
      url === "/api/auth/me" ? jsonResponse(staffUser) : undefined,
    );
    renderWithClient(<SellerStaffView />);

    expect(
      await screen.findByText("You don't have access to this section"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "How to become a seller" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Add staff" }),
    ).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain(
      "/api/seller/staff",
    );
  });
});
