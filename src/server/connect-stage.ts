import { comparableAddresses, normalizeIp } from "./server-address";

export const CONNECT_STAGES = ["open", "started", "failed", "enrolled", "reporting"] as const;
export type ConnectStage = (typeof CONNECT_STAGES)[number];

/** What happens to a code: the script is fetched, it reports an error, the agent enrolls, the agent's first report arrives. */
export type ConnectEvent = "fetched" | "failed" | "enrolled" | "reported";

/** What the install script can report when it stops, mapped to what the app shows. Anything else gets the generic text. */
export const FAIL_REASONS: Record<string, string> = {
  bundle_download: "Der Agent konnte nicht geladen werden",
  enroll_failed: "Der Server konnte sich nicht verbinden",
  no_root: "Der Befehl braucht root oder sudo",
  no_systemd: "Kein systemd gefunden",
  node_download: "Node konnte nicht geladen werden",
  node_unusable: "Das geladene Node läuft auf diesem System nicht",
  not_linux: "Der Agent läuft nur auf Linux",
  service_not_active: "Der Agent startet nicht",
  unsupported_arch: "Diese Prozessor Architektur wird nicht unterstützt",
  user_create: "Der Benutzer om-agent konnte nicht angelegt werden"
};
const GENERIC_FAIL_REASON = "Die Installation ist fehlgeschlagen";

export function failReasonText(key: string | null): string | null {
  return key === null ? null : (FAIL_REASONS[key] ?? GENERIC_FAIL_REASON);
}

/**
 * The stage after an event, or null when nothing changes. A stage only moves forward: a script fetched again after the
 * agent enrolled must not send the app back to "waiting", and an error only counts before the agent has a token.
 * After a failure the same command may be run again, so "fetched" leaves "failed".
 */
export function nextStage(current: ConnectStage, event: ConnectEvent): ConnectStage | null {
  const beforeEnroll = current === "open" || current === "started" || current === "failed";

  switch (event) {
    case "fetched":
      return current === "open" || current === "failed" ? "started" : null;
    case "failed":
      return beforeEnroll ? "failed" : null;
    case "enrolled":
      return beforeEnroll ? "enrolled" : null;
    case "reported":
      return current === "enrolled" ? "reporting" : null;
  }
}

/** Whether the install came from the address the user entered. `from` is shown as "Hat sich von ... gemeldet". */
export type AddressMatch = { matches: boolean; from: string };

/** Null when there is nothing to compare: the entered address is private, unknown or the request carries no address. */
export function matchSource(sourceIp: string | undefined, resolved: string[]): AddressMatch | null {
  const expected = comparableAddresses(resolved);
  if (!sourceIp || expected.length === 0) return null;

  const from = normalizeIp(sourceIp);
  return { from, matches: expected.includes(from) };
}
