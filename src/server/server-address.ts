import { lookup } from "node:dns/promises";
import { isIPv4, isIPv6 } from "node:net";

const LOOKUP_TIMEOUT_MS = 3000;
const MAX_HOST_LENGTH = 253;
const MAX_LABEL_LENGTH = 63;
const LABEL_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

export type AddressKind = "ipv4" | "ipv6" | "hostname" | "invalid";

export type ParsedAddress = { kind: AddressKind; normalized: string };

/** What the app shows under the address field. `found` is false for a domain that does not resolve. */
export type AddressCheck = ParsedAddress & { resolved: string[]; private: boolean; found: boolean };

/** Resolves a host name to its IPs. Injected in tests, the real one is `dns.promises.lookup`. */
export type HostLookup = (host: string) => Promise<string[]>;

/**
 * Sorts what the user typed into IPv4, IPv6, host name or nothing valid. Ports, schemes and paths are not accepted: the
 * address only says which machine this is. A last label of digits only is no top level domain, so "999.1.1.1" is invalid.
 */
export function parseAddress(input: string): ParsedAddress {
  const trimmed = input.trim().toLowerCase();
  const unbracketed = trimmed.startsWith("[") && trimmed.endsWith("]") ? trimmed.slice(1, -1) : trimmed;

  if (isIPv4(unbracketed)) return { kind: "ipv4", normalized: unbracketed };
  if (isIPv6(unbracketed)) return { kind: "ipv6", normalized: unbracketed };

  const host = trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed;
  const labels = host.split(".");
  const valid =
    host.length > 0 &&
    host.length <= MAX_HOST_LENGTH &&
    labels.every((label) => label.length <= MAX_LABEL_LENGTH && LABEL_PATTERN.test(label)) &&
    !/^\d+$/.test(labels[labels.length - 1]);

  return valid ? { kind: "hostname", normalized: host } : { kind: "invalid", normalized: trimmed };
}

/** Loopback, link local, RFC 1918, carrier grade NAT (Tailscale) and IPv6 unique local: addresses of a home or private network. */
export function isPrivateAddress(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return isPrivateAddress(mapped[1]);

  if (isIPv4(ip)) {
    const [first, second] = ip.split(".").map(Number);
    return (
      first === 10 ||
      first === 127 ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      (first === 100 && second >= 64 && second <= 127)
    );
  }

  const lower = ip.toLowerCase();
  return lower === "::1" || /^f[cd][0-9a-f]{2}:/.test(lower) || /^fe[89ab][0-9a-f]:/.test(lower);
}

/** The address as the peer of a connection reports it: "::ffff:203.0.113.7" is the IPv4 203.0.113.7. */
export function normalizeIp(ip: string): string {
  return ip.toLowerCase().replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/, "$1");
}

/**
 * Checks an address: format, and for a host name what it points to. The backend only asks DNS and never connects to the
 * address, so a made up host name cannot make the backend call anything.
 */
export async function checkAddress(input: string, resolve: HostLookup = resolveHost): Promise<AddressCheck> {
  const parsed = parseAddress(input);

  if (parsed.kind === "invalid") return { ...parsed, found: false, private: false, resolved: [] };
  if (parsed.kind !== "hostname") return { ...parsed, found: true, private: isPrivateAddress(parsed.normalized), resolved: [parsed.normalized] };

  const resolved = [...new Set((await resolve(parsed.normalized)).map(normalizeIp))];
  return { ...parsed, found: resolved.length > 0, private: resolved.length > 0 && resolved.every(isPrivateAddress), resolved };
}

/** Public addresses the server was expected to come from. Empty when there is nothing to compare, for example at home. */
export function comparableAddresses(resolved: string[]): string[] {
  return resolved.filter((ip) => !isPrivateAddress(ip));
}

async function resolveHost(host: string): Promise<string[]> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<string[]>((resolve) => {
    timer = setTimeout(() => resolve([]), LOOKUP_TIMEOUT_MS);
  });

  try {
    const lookedUp = lookup(host, { all: true }).then((entries) => entries.map((entry) => entry.address));
    // A host that does not resolve (ENOTFOUND) is a normal answer for the app, not an error.
    return await Promise.race([lookedUp.catch(() => []), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
