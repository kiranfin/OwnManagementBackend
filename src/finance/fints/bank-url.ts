import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const BLOCKED_SUFFIXES = [".local", ".internal", ".lan", ".home", ".localhost"];

/** True for addresses that only exist inside a network: loopback, private, link local, carrier grade NAT and unique local. */
export function isPrivateAddress(address: string): boolean {
  if (address.includes(":")) {
    const lower = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)?.[1];

    if (mapped) return isPrivateAddress(mapped);

    return lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb");
  }

  const [a, b] = address.split(".").map(Number);

  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** The syntax checks that need no network: https, a host name, no login in the address, no local names. */
export function checkBankUrlSyntax(raw: string): URL | null {
  let url: URL;

  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();

  if (url.protocol !== "https:" || url.username || url.password || isIP(host.replace(/^\[|\]$/g, "")) !== 0) return null;

  if (!host.includes(".") || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return null;

  return url;
}

/**
 * The FinTS address is typed by the user and receives their PIN, so it must be a public https address of a bank.
 * The name is resolved once to keep an address that points into the server's own network out.
 */
export async function assertPublicBankUrl(raw: string): Promise<string | null> {
  const url = checkBankUrlSyntax(raw);

  if (!url) return null;

  try {
    const addresses = await lookup(url.hostname, { all: true });

    if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) return null;
  } catch {
    return null;
  }

  return url.toString();
}
