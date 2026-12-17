import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { hostname, networkInterfaces, platform } from "node:os";
import { BackendError, enrollWithBackend } from "./client";
import { parseEnvFile, settingsPath } from "./config";
import { VIRTUAL_INTERFACES, readHostInfo } from "./stats";
import { EnrollAnswer, EnrollHints } from "./types";

const MACHINE_ID_FILES = ["/etc/machine-id", "/var/lib/dbus/machine-id"];
const MODEL_FILES = ["/sys/class/dmi/id/product_name", "/proc/device-tree/model"];
const VENDOR_FILE = "/sys/class/dmi/id/sys_vendor";

/** Reads a small text file, null when it does not exist (other systems, containers without /sys). */
export type TextReader = (path: string) => string | null;

export const readTextFile: TextReader = (path) => {
  try {
    return readFileSync(path, "utf8").replaceAll("\0", "").trim() || null;
  } catch {
    return null;
  }
};

/**
 * The id the backend uses to recognise this machine when the command runs again. Only Linux has one for sure, other systems
 * (a development machine) fall back to the host name so enrolling can be tried there.
 */
export function readMachineId(read: TextReader, env: NodeJS.ProcessEnv = process.env, system: string = platform(), host: string = hostname()): string | null {
  const known = env.OM_MACHINE_ID?.trim() || MACHINE_ID_FILES.map(read).find(Boolean);
  return known || (system === "linux" ? null : `${system}-${host}`);
}

type Interfaces = ReturnType<typeof networkInterfaces>;

/** First IPv4 address of a real interface (not loopback, not a Docker or VM bridge), null when there is none. */
export function primaryAddress(interfaces: Interfaces): string | null {
  for (const [name, entries] of Object.entries(interfaces)) {
    if (VIRTUAL_INTERFACES.test(name)) continue;

    const found = entries?.find((entry) => (entry.family === "IPv4" || Number(entry.family) === 4) && !entry.internal);
    if (found) return found.address;
  }

  return null;
}

/** What the machine says about itself. Every part is optional, a missing file only means a worse guess. */
export function readHints(read: TextReader, interfaces: Interfaces): EnrollHints {
  return { address: primaryAddress(interfaces), model: MODEL_FILES.map(read).find(Boolean) ?? null, vendor: read(VENDOR_FILE) };
}

/** `agent.env` with the new address and token. A `DOCKER_HOST` line of an earlier install stays. */
export function renderEnvFile(url: string, token: string, existing: string): string {
  const dockerHost = parseEnvFile(existing).DOCKER_HOST;
  return `OM_URL=${url}\nOM_TOKEN=${token}\n${dockerHost ? `DOCKER_HOST=${dockerHost}\n` : ""}`;
}

function readExisting(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}

/** Enrolls this machine and writes the settings. Returns the name the server has in the app. */
export async function enroll(url: string, code: string, path: string = settingsPath()): Promise<string> {
  const machineId = readMachineId(readTextFile);
  if (!machineId) throw new Error("Auf diesem Rechner gibt es keine /etc/machine-id, der Agent kann ihn nicht wiedererkennen");

  const answer: EnrollAnswer = await enrollWithBackend(url, {
    code,
    hints: readHints(readTextFile, networkInterfaces()),
    info: await readHostInfo(),
    machineId
  });

  mkdirSync(dirname(path), { mode: 0o755, recursive: true });
  writeFileSync(path, renderEnvFile(url, answer.token, readExisting(path)), { mode: 0o600 });

  return answer.name;
}

/** `node index.js enroll <url> <code>`: prints only the server name on success, the reason on stderr otherwise. */
export async function runEnroll(args: string[]): Promise<void> {
  const [rawUrl, code] = args;
  const url = rawUrl?.replace(/\/+$/, "");

  if (!url || !/^https?:\/\/[^\s/]+$/i.test(url) || !code) {
    console.error("om-agent: usage: node index.js enroll <https://address> <code>");
    process.exit(2);
  }

  try {
    console.log(await enroll(url, code));
  } catch (error) {
    const reason = error instanceof BackendError ? (error.detail ?? error.message) : error instanceof Error ? error.message : String(error);
    console.error(`om-agent: ${reason}`);
    process.exit(1);
  }
}
