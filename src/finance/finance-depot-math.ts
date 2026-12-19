export type HoldingValues = { costCents: number | null; dayChangeBp: number | null; valueCents: number | null };

/**
 * Change of the depot since yesterday's close. Each holding gives its day change in basis points of yesterday's
 * value, so yesterday's value is `value / (1 + change)`. Holdings with an unknown value or change are left out of the
 * sum, and the result is `null` when none is known: a missing number is never shown as 0 %.
 */
export function depotDayChange(holdings: HoldingValues[]): { bp: number; cents: number } | null {
  let change = 0;
  let value = 0;
  let known = 0;

  for (const holding of holdings) {
    if (holding.valueCents === null || holding.dayChangeBp === null) continue;

    const before = (holding.valueCents * 10_000) / (10_000 + holding.dayChangeBp);

    change += holding.valueCents - before;
    value += holding.valueCents;
    known++;
  }

  if (known === 0 || value - change <= 0) return null;

  return { bp: Math.round((change / (value - change)) * 10_000), cents: Math.round(change) };
}

/** What a holding gained since it was bought, in cents and basis points of the cost. `null` while the cost is unknown. */
export function holdingGain(holding: HoldingValues): { bp: number; cents: number } | null {
  if (holding.valueCents === null || holding.costCents === null || holding.costCents <= 0) return null;

  const cents = holding.valueCents - holding.costCents;

  return { bp: Math.round((cents / holding.costCents) * 10_000), cents };
}

/** What the whole depot gained since the purchases: the sum over the positions whose cost is known, as a share of that cost. */
export function depotGain(holdings: HoldingValues[]): { bp: number; cents: number } | null {
  let cost = 0;
  let value = 0;

  for (const holding of holdings) {
    if (holding.valueCents === null || holding.costCents === null || holding.costCents <= 0) continue;

    cost += holding.costCents;
    value += holding.valueCents;
  }

  return cost > 0 ? { bp: Math.round(((value - cost) / cost) * 10_000), cents: value - cost } : null;
}
