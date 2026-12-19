const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

/**
 * Euro amount to cents without floating point error. Accepts a number or a decimal string ("1234.5", "-0.05").
 * Anything else, including `null` and empty text, is `null`, which means unknown and never zero.
 */
export function toCents(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) : null;

  if (typeof value !== "string") return null;

  const match = DECIMAL.exec(value.trim());

  if (!match) return null;

  const [, sign, whole, fraction = ""] = match;
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2)) + (Number(fraction.charAt(2) || "0") >= 5 ? 1 : 0);

  return sign === "-" ? -cents : cents;
}

/** A ratio (0.012 is 1.2 %) or a percent number to basis points. `null` stays unknown. */
export function toBasisPoints(value: unknown, unit: "ratio" | "percent"): number | null {
  const number = typeof value === "string" ? Number(value) : value;

  if (typeof number !== "number" || !Number.isFinite(number)) return null;

  return Math.round(number * (unit === "ratio" ? 10_000 : 100));
}
