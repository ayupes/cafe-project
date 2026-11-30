/**
 * KOVA Currency & Pricing Utility
 * All monetary amounts are represented as integer paise (1 INR = 100 paise).
 */

/**
 * Centralized inclusive GST tax rate for café items (5% GST).
 */
export const INCLUSIVE_GST_RATE = 0.05;

/**
 * Calculates the included GST amount in integer paise from a tax-inclusive total.
 * Formula:
 *   taxablePaise = Math.round(totalInclusivePaise / (1 + rate))
 *   includedGstPaise = totalInclusivePaise - taxablePaise
 * Deterministic rounding ensures taxable + tax = total exactly.
 */
export function calculateIncludedGstPaise(
  totalInclusivePaise: number | undefined | null,
  rate = INCLUSIVE_GST_RATE
): number {
  if (!totalInclusivePaise || totalInclusivePaise <= 0 || isNaN(totalInclusivePaise)) {
    return 0;
  }
  const taxablePaise = Math.round(totalInclusivePaise / (1 + rate));
  return totalInclusivePaise - taxablePaise;
}

export function formatPaise(paise: number | undefined | null, includeDecimals = false): string {
  if (paise === undefined || paise === null || isNaN(paise)) return includeDecimals ? "₹0.00" : "₹0";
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
