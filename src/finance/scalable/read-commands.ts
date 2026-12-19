/**
 * The only commands the backend may run with the Scalable CLI. Every argument list is built from this table and
 * checked against it again right before it is executed, so a trade, a savings plan change or any other write
 * cannot be started from this module, whatever the caller passes.
 */

export const CHART_TIMEFRAMES = ["1d", "7d", "1m", "3m", "6m", "ytd", "1y", "max"] as const;
export type ChartTimeframe = (typeof CHART_TIMEFRAMES)[number];

/** `{name}` is a parameter slot, everything else must match literally. */
type Template = { fixed: string[]; optional?: string[] };

export const READ_COMMANDS = {
  cashBreakdown: { fixed: ["broker", "cash-breakdown", "--json"] },
  chart: { fixed: ["broker", "chart", "--timeframe", "{timeframe}", "--json"] },
  holdings: { fixed: ["broker", "holdings", "--json"] },
  login: { fixed: ["login", "--local-read-only"] },
  portfolios: { fixed: ["broker", "portfolios", "--json"] },
  quote: { fixed: ["broker", "quote", "--isin", "{isin}", "--json"] },
  savingsPlans: { fixed: ["broker", "savings-plans", "--json"] },
  selectPortfolio: { fixed: ["broker", "context", "select", "--portfolio-id", "{portfolioId}", "--json"] },
  transactions: { fixed: ["broker", "transactions", "--json"], optional: ["--cursor", "{cursor}"] },
  whoami: { fixed: ["whoami", "--json"] }
} as const satisfies Record<string, Template>;

export type ReadCommandName = keyof typeof READ_COMMANDS;

export type ReadParams = { cursor?: string; isin?: string; portfolioId?: string; timeframe?: ChartTimeframe };

// A value never starts with "-", so it can not be read as another flag. The cursor of the CLI may hold a pipe and a space (one
// argument of an argument list, there is no shell that could split it).
const PARAM_PATTERNS: Record<string, RegExp> = {
  cursor: /^[A-Za-z0-9_=+/.:|][A-Za-z0-9_=+/.:| -]{0,499}$/,
  isin: /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/,
  portfolioId: /^[A-Za-z0-9_][A-Za-z0-9_-]{0,99}$/,
  timeframe: new RegExp(`^(${CHART_TIMEFRAMES.join("|")})$`)
};

function fill(token: string, params: ReadParams): string {
  const slot = /^\{(\w+)\}$/.exec(token)?.[1];

  if (!slot) return token;

  const value = params[slot as keyof ReadParams];

  if (value === undefined || !PARAM_PATTERNS[slot]?.test(value)) throw new Error(`Invalid or missing parameter ${slot} for a Scalable command`);

  return value;
}

/** The argument list of a command from the table, with its parameters checked. */
export function buildReadArgs(name: ReadCommandName, params: ReadParams = {}): string[] {
  const template: Template | undefined = (READ_COMMANDS as Record<string, Template | undefined>)[name];

  if (!template) throw new Error(`Scalable command "${String(name)}" is not allowed`);

  const withOptional = template.optional && params.cursor !== undefined ? [...template.fixed, ...template.optional] : template.fixed;

  return withOptional.map((token) => fill(token, params));
}

/** Throws unless the argument list is exactly one of the allowed commands. Used right before the CLI is started. */
export function assertReadOnlyArgs(args: readonly string[]): ReadCommandName {
  for (const [name, template] of Object.entries(READ_COMMANDS) as [ReadCommandName, Template][]) {
    for (const length of [template.fixed.length, template.fixed.length + (template.optional?.length ?? 0)]) {
      if (args.length !== length) continue;

      const tokens = [...template.fixed, ...(template.optional ?? [])].slice(0, length);
      const matches = tokens.every((token, index) => {
        const slot = /^\{(\w+)\}$/.exec(token)?.[1];

        return slot ? PARAM_PATTERNS[slot]?.test(args[index]) === true : token === args[index];
      });

      if (matches) return name;
    }
  }

  throw new Error("This Scalable command is not on the read only list");
}
