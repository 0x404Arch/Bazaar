import { apiFetch, type Paginated } from "@/shared/lib/api";
import { API_URLS } from "@/shared/lib/api-urls";
import type {
  SellerOverview,
  StaffPermission,
  VendorStaff,
  VendorStaffInput,
} from "./types";

export function fetchSellerOverview(): Promise<SellerOverview> {
  return apiFetch<SellerOverview>(API_URLS.sellerOverview);
}

export async function fetchVendorStaff(): Promise<VendorStaff[]> {
  const staff: VendorStaff[] = [];
  for (let page = 1; ; page += 1) {
    const query = page > 1 ? `?page=${page}` : "";
    const data = await apiFetch<Paginated<VendorStaff>>(
      `${API_URLS.sellerStaff.collection}${query}`,
    );
    staff.push(...data.results);
    if (!data.next) {
      return staff;
    }
  }
}

export function addVendorStaff(
  input: VendorStaffInput,
): Promise<VendorStaff> {
  return apiFetch<VendorStaff>(API_URLS.sellerStaff.collection, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateVendorStaff(
  id: number,
  permissions: StaffPermission[],
): Promise<VendorStaff> {
  return apiFetch<VendorStaff>(API_URLS.sellerStaff.detail(id), {
    method: "PATCH",
    body: JSON.stringify({ permissions }),
  });
}

export function removeVendorStaff(id: number): Promise<null> {
  return apiFetch<null>(API_URLS.sellerStaff.detail(id), {
    method: "DELETE",
  });
}
