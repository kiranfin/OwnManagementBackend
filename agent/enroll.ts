import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { hostname, platform } from "node:os";
import { BackendError, enrollWithBackend } from "./client";
import { BACKEND_URL_PATTERN, parseEnvFile, settingsPath } from "./config";
import { readHostInfo } from "./stats";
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

/** What the machine says about itself. Every part is optional, a missing file only means a worse guess. */
export function readHints(read: TextReader): EnrollHints {
  return { model: MODEL_FILES.map(read).find(Boolean) ?? null, vendor: read(VENDOR_FILE) };
}

/** `agent.env` with the new address and token. A `DOCKER_HOST` line of an earlier install stays. */
export function renderEnvFile(url: string, token: string, existing: string): string {
  const dockerHost = parseEnvFile(existing).DOCKER_HOST;
  return `OM_URL=${url}\nOM_TOKEN=${token}\n${dockerHost ? `DOCKER_HOST=${dockerHost}\n` : ""}`;
}

/**
 * The token this machine's agent already uses, but only for the same backend: it proves to the backend that the
 * machine's agent may be shared with another account. A token of another backend is of no use there and is not sent.
 */
export function existingTokenFor(url: string, existing: string): string | undefined {
  const values = parseEnvFile(existing);
  return values.OM_URL?.replace(/\/+$/, "") === url && values.OM_TOKEN ? values.OM_TOKEN : undefined;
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

  const existing = readExisting(path);
  const answer: EnrollAnswer = await enrollWithBackend(url, {
    code,
    existingToken: existingTokenFor(url, existing),
    hints: readHints(readTextFile),
    info: await readHostInfo(),
    machineId
  });

  mkdirSync(dirname(path), { mode: 0o755, recursive: true });
  writeFileSync(path, renderEnvFile(url, answer.token, existing), { mode: 0o600 });

  return answer.name;
}

/** `node index.js enroll <url> <code>`: prints only the server name on success, the reason on stderr otherwise. */
export async function runEnroll(args: string[]): Promise<void> {
  const [rawUrl, code] = args;
  const url = rawUrl?.replace(/\/+$/, "");

  if (!url || !BACKEND_URL_PATTERN.test(url) || !code) {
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
