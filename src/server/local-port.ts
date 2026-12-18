import { parseHostPort } from "./check-target";
import { CheckKind } from "./server.types";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "0.0.0.0"];

/** Port of a target that points to the machine of its agent, null for remote hosts and for kinds without a port. */
export function localPort(kind: CheckKind, target: string): number | null {
  if (kind === "minecraft" || kind === "tcp") {
    const address = parseHostPort(target);
    return address && LOCAL_HOSTS.includes(address.host) ? address.port : null;
  }
  if (kind !== "http") return null;

  try {
    const parsed = new URL(target);
    if (!LOCAL_HOSTS.includes(parsed.hostname.replace(/^\[|\]$/g, ""))) return null;
    if (parsed.port) return Number(parsed.port);
    return parsed.protocol === "https:" ? 443 : 80;
  } catch {
    return null;
  }
}
