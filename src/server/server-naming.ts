import { SERVER_COLORS, ServerColor } from "./server.types";

const MAX_NAME_LENGTH = 60;
const MAX_SHORT_LENGTH = 3;
const MAX_SHORT_NUMBER = 99;

/** Providers recognised in the DMI vendor or product name. Anything else stays empty, the user can type it. */
const PROVIDER_HINTS: { pattern: RegExp; provider: string }[] = [
  { pattern: /hetzner/i, provider: "Hetzner" },
  { pattern: /digitalocean/i, provider: "DigitalOcean" },
  { pattern: /amazon ec2|\bamazon\b/i, provider: "AWS" },
  { pattern: /google compute|\bgoogle\b/i, provider: "Google Cloud" },
  { pattern: /ovh/i, provider: "OVH" },
  { pattern: /vultr/i, provider: "Vultr" },
  { pattern: /oraclecloud|oracle cloud/i, provider: "Oracle Cloud" },
  { pattern: /microsoft.*virtual machine|hyper-v/i, provider: "Azure" },
  { pattern: /raspberry pi/i, provider: "Raspberry Pi" }
];

/** The host name without its domain, "Server n" when the machine does not tell one. */
export function nameFromHostname(hostname: string | null | undefined, fallbackNumber: number): string {
  const label = (hostname ?? "").trim().split(".")[0]?.trim() ?? "";
  return label ? label.slice(0, MAX_NAME_LENGTH) : `Server ${fallbackNumber}`;
}

/** Up to three characters for the tag tile, different from the ones the user already has ("KI", then "KIR", ...). */
export function pickShort(name: string, taken: string[]): string {
  const used = new Set(taken.map((short) => short.toUpperCase()));
  const letters = name.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const initials = name
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("");
  const stem = (letters || "S").slice(0, MAX_SHORT_LENGTH - 1);
  const candidates = [letters.slice(0, 2), letters.slice(0, MAX_SHORT_LENGTH), initials.slice(0, MAX_SHORT_LENGTH)];

  for (let number = 2; number <= MAX_SHORT_NUMBER; number += 1) candidates.push(`${stem}${number}`.slice(0, MAX_SHORT_LENGTH));

  return candidates.find((candidate) => candidate.length >= 2 && !used.has(candidate)) ?? "S";
}

/** The first color nobody uses yet, then the least used one, in the order of `SERVER_COLORS`. */
export function pickColor(used: string[]): ServerColor {
  const counts = new Map<string, number>(SERVER_COLORS.map((color) => [color, 0]));

  for (const color of used) if (counts.has(color)) counts.set(color, (counts.get(color) ?? 0) + 1);

  return SERVER_COLORS.reduce((best, color) => ((counts.get(color) ?? 0) < (counts.get(best) ?? 0) ? color : best), SERVER_COLORS[0]);
}

/** A cloud provider or Raspberry Pi recognised from what the machine tells about itself, else null. */
export function providerFromHints(vendor: string | null | undefined, model: string | null | undefined): string | null {
  const text = `${vendor ?? ""} ${model ?? ""}`;
  return PROVIDER_HINTS.find((hint) => hint.pattern.test(text))?.provider ?? null;
}
