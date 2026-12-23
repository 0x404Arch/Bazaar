/** Prices arrive as decimal strings such as "120.00". */
export function formatPrice(price: string): string {
  const amount = Number(price);
  if (!Number.isFinite(amount)) {
    return `₹${price}`;
  }
  return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}
