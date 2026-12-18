import { execFile } from "node:child_process";
import { uptime } from "node:os";
import { promisify } from "node:util";
import { failure, success, timeoutText } from "./check-result";
import { CheckDetails, HealthCheckResult } from "./types";

const run = promisify(execFile);
/** No leading dash, so a unit name can never be read as an option. */
const UNIT_PATTERN = /^[A-Za-z0-9@._:][A-Za-z0-9@._:-]*$/;
const UNIT_SUFFIX = /\.(service|socket|timer|mount|path|target|slice|scope)$/;
const PROPERTIES = ["LoadState", "ActiveState", "SubState", "NRestarts", "MemoryCurrent", "ActiveEnterTimestampMonotonic"];
/** systemd answers "18446744073709551615" for a counter it does not have. */
const UNSET_COUNTER = 2 ** 63;
const ACTIVE_STATES = ["active", "reloading"];

export type UnitProperties = Record<string, string>;

/** The unit name as `systemctl` wants it: `.service` is added when the user gave no type. Null for names with odd characters. */
export function normalizeUnit(raw: string): string | null {
  const unit = raw.trim();
  if (!unit || !UNIT_PATTERN.test(unit)) return null;
  return UNIT_SUFFIX.test(unit) ? unit : `${unit}.service`;
}

/** The `Key=Value` lines of `systemctl show`. */
export function parseSystemctlShow(text: string): UnitProperties {
  const properties: UnitProperties = {};

  for (const line of text.split("\n")) {
    const separator = line.indexOf("=");
    if (separator > 0) properties[line.slice(0, separator)] = line.slice(separator + 1).trim();
  }

  return properties;
}

/** What the properties of a unit mean for the check. `now` and `bootUptimeSeconds` are parameters so the time math is testable. */
export function evaluateUnit(properties: UnitProperties, now = Date.now(), bootUptimeSeconds = uptime()): HealthCheckResult {
  if (properties.LoadState === "not-found") {
    return failure({ error: "Unit nicht gefunden", reason: "unit_missing" });
  }

  const state = properties.ActiveState ?? "";
  const details = unitDetails(properties, now, bootUptimeSeconds);

  if (!ACTIVE_STATES.includes(state)) {
    return failure({ details, error: inactiveText(state, properties.SubState), reason: "unit_failed" });
  }

  return success({ details, latencyMs: null });
}

function inactiveText(state: string, subState: string | undefined) {
  if (state === "failed") return "Unit ist fehlgeschlagen";
  if (state === "activating") return subState === "auto-restart" ? "Unit startet nach einem Absturz neu" : "Unit startet gerade";
  if (state === "deactivating") return "Unit wird beendet";
  return "Unit ist nicht aktiv";
}

function unitDetails(properties: UnitProperties, now: number, bootUptimeSeconds: number): CheckDetails | null {
  const details: CheckDetails = {};

  const restarts = Number(properties.NRestarts);
  if (properties.NRestarts && Number.isInteger(restarts)) details.restarts = restarts;

  const memory = Number(properties.MemoryCurrent);
  if (properties.MemoryCurrent && Number.isFinite(memory) && memory < UNSET_COUNTER) details.memoryBytes = memory;

  // The monotonic timestamp is microseconds since boot: no time zone names to parse, and it works on old systemd.
  const monotonicMicros = Number(properties.ActiveEnterTimestampMonotonic);
  if (monotonicMicros > 0 && ACTIVE_STATES.includes(properties.ActiveState ?? "")) {
    details.activeSince = new Date(now - bootUptimeSeconds * 1000 + monotonicMicros / 1000).toISOString();
  }

  return Object.keys(details).length ? details : null;
}

/** The check of the Dienst kind for a systemd unit. Works unprivileged: `systemctl show` talks to systemd over D-Bus. */
export async function checkSystemd(target: string, timeoutMs: number): Promise<HealthCheckResult> {
  const unit = normalizeUnit(target);
  if (!unit) return failure({ error: "Ungültiger Unit Name", reason: "error" });

  try {
    const { stdout } = await run("systemctl", ["show", unit, `--property=${PROPERTIES.join(",")}`], { timeout: timeoutMs });
    return evaluateUnit(parseSystemctlShow(stdout));
  } catch (error) {
    const failed = error as NodeJS.ErrnoException & { killed?: boolean };

    if (failed.code === "ENOENT") return failure({ error: "systemctl ist auf diesem Server nicht vorhanden", reason: "error" });
    if (failed.killed) return failure({ error: timeoutText(timeoutMs), reason: "timeout" });
    return failure({ error: failed.message.slice(0, 200), reason: "error" });
  }
}
