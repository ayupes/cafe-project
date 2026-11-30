/**
 * KOVA Currency Utility
 * All monetary amounts are represented as integer paise (1 INR = 100 paise).
 */

export function formatPaise(paise: number | undefined | null, includeDecimals = false): string {
  if (paise === undefined || paise === null || isNaN(paise)) return "₹0";
  const inr = paise / 100;
  if (!includeDecimals && Number.isInteger(inr)) {
    return `₹${inr.toLocaleString("en-IN")}`;
  }
  return `₹${inr.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function paiseToInr(paise: number | undefined | null): number {
  return (paise || 0) / 100;
}
