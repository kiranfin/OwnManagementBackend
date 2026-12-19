/** Keeps the country and check digits and the last four characters, so an IBAN can be recognised but not used. */
export function maskIban(iban: string | null | undefined): string | null {
  const compact = iban?.replace(/\s+/g, "") ?? "";

  if (compact.length < 8) return null;

  return `${compact.slice(0, 4)} •••• ${compact.slice(-4)}`;
}
