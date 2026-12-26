"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/shared/lib/api";
import { useHydrated } from "@/shared/hooks/use-hydrated";
import {
  addVendorStaff,
  fetchSellerOverview,
  fetchVendorStaff,
  removeVendorStaff,
  updateVendorStaff,
} from "./services";
import type { StaffPermission, VendorStaffInput } from "./types";

export const sellerOverviewKey = ["seller-overview"] as const;
export const vendorStaffKey = ["vendor-staff"] as const;

/**
 * Skips retries for 404s (an out-of-range page will not change on retry) and
 * otherwise keeps the client's configured retry count (3 by default).
 */
function useSellerRetry() {
  const queryClient = useQueryClient();
  const configured = queryClient.getDefaultOptions().queries?.retry;
  if (configured === false) {
    return false;
  }
  const retries = typeof configured === "number" ? configured : 3;
  return (failureCount: number, error: Error) =>
    !(error instanceof ApiError && error.status === 404) &&
    failureCount < retries;
}

export function useSellerOverview() {
  const hydrated = useHydrated();
  const retry = useSellerRetry();
  return useQuery({
    queryKey: hydrated
      ? sellerOverviewKey
      : ([...sellerOverviewKey, "hydrating"] as const),
    queryFn: fetchSellerOverview,
    retry,
    enabled: hydrated,
  });
}

export function useVendorStaff() {
  const hydrated = useHydrated();
  const retry = useSellerRetry();
  return useQuery({
    queryKey: hydrated
      ? vendorStaffKey
      : ([...vendorStaffKey, "hydrating"] as const),
    queryFn: fetchVendorStaff,
    retry,
    enabled: hydrated,
  });
}

function useInvalidateVendorStaff() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: vendorStaffKey });
}

export function useAddVendorStaff() {
  const invalidate = useInvalidateVendorStaff();
  return useMutation({
    mutationFn: (input: VendorStaffInput) => addVendorStaff(input),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateVendorStaff() {
  const invalidate = useInvalidateVendorStaff();
  return useMutation({
    mutationFn: ({
      id,
      permissions,
    }: {
      id: number;
      permissions: StaffPermission[];
    }) => updateVendorStaff(id, permissions),
    onSuccess: () => invalidate(),
  });
}

export function useRemoveVendorStaff() {
  const invalidate = useInvalidateVendorStaff();
  return useMutation({
    mutationFn: (id: number) => removeVendorStaff(id),
    onSuccess: () => invalidate(),
  });
}
