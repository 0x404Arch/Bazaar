import { describe, expect, it } from "vitest";
import type { DeliverySettings } from "./types";
import {
  ORDER_STATUS_LABELS,
  SELLER_STATUS_TRANSITIONS,
  deliveryFeeFor,
  sellerStatusActionLabel,
  sellerStatusTransitions,
} from "./utils";

const settings: DeliverySettings = {
  delivery_fee: "40.00",
  free_delivery_above: "500.00",
};

describe("orders utils", () => {
  it("estimates the fee from the server's delivery settings", () => {
    expect(deliveryFeeFor(0, settings)).toBe(40);
    expect(deliveryFeeFor(499.99, settings)).toBe(40);
  });

  it("waives the fee from the threshold up", () => {
    expect(deliveryFeeFor(500, settings)).toBe(0);
    expect(deliveryFeeFor(900, settings)).toBe(0);
  });

  it("charges the fee when no threshold is configured", () => {
    expect(
      deliveryFeeFor(1000, { ...settings, free_delivery_above: null }),
    ).toBe(40);
  });

  it("charges nothing when the configured fee is zero", () => {
    expect(
      deliveryFeeFor(120, { delivery_fee: "0.00", free_delivery_above: null }),
    ).toBe(0);
  });

  it("uses a custom fee and threshold", () => {
    const custom: DeliverySettings = {
      delivery_fee: "25.50",
      free_delivery_above: "1000.00",
    };
    expect(deliveryFeeFor(999.99, custom)).toBe(25.5);
    expect(deliveryFeeFor(1000, custom)).toBe(0);
  });

  it("compares float-prone subtotals to the threshold in paise", () => {
    const custom: DeliverySettings = {
      delivery_fee: "40.00",
      free_delivery_above: "99.95",
    };
    expect(deliveryFeeFor(19.99 * 5, custom)).toBe(0);
    expect(deliveryFeeFor(99.94, custom)).toBe(40);
  });

  it("describes the legal seller status transitions and labels", () => {
    expect(SELLER_STATUS_TRANSITIONS.pending).toEqual([
      "confirmed",
      "cancelled",
    ]);
    expect(sellerStatusTransitions("pending")).toEqual([
      "confirmed",
      "cancelled",
    ]);
    expect(sellerStatusTransitions("confirmed")).toEqual([
      "shipped",
      "cancelled",
    ]);
    expect(sellerStatusTransitions("shipped")).toEqual(["delivered"]);
    expect(sellerStatusTransitions("delivered")).toEqual([]);
    expect(sellerStatusTransitions("cancelled")).toEqual([]);
    expect(sellerStatusTransitions("bogus")).toEqual([]);
    expect(ORDER_STATUS_LABELS.shipped).toBe("Shipped");
    expect(sellerStatusActionLabel("pending", "confirmed")).toBe("Confirm");
    expect(sellerStatusActionLabel("confirmed", "shipped")).toBe(
      "Mark shipped",
    );
    expect(sellerStatusActionLabel("shipped", "delivered")).toBe(
      "Mark delivered",
    );
    expect(sellerStatusActionLabel("pending", "cancelled")).toBe("Cancel");
  });
});
