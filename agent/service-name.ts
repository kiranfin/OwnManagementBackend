import type { NameSource } from "./types";

// Pure helpers that turn the hints the agent can collect about a listening process into one readable name.
// Nothing in here touches the file system, so everything is easy to test with plain strings.

export type NameCandidate = { source: Exclude<NameSource, "port">; value: string | null | undefined };

export type PickedName = { name: string; nameSource: NameSource };

/** Folders that say nothing about what runs in them. Matched case insensitive. */
const GENERIC_FOLDERS = new Set([
  "app",
  "apps",
  "bin",
  "build",
  "current",
  "dist",
  "home",
  "lib",
  "local",
  "node_modules",
  "opt",
  "out",
  "releases",
  "root",
  "server",
  "services",
  "src",
  "srv",
  "tmp",
  "usr",
  "var",
  "www"
]);

/** Names that tell nothing, whichever source they come from. */
const GENERIC_NAMES = new Set([
  "api",
  "app",
  "backend",
  "error",
  "healthy",
  "index",
  "localhost",
  "main",
  "node",
  "nodejs",
  "not found",
  "ok",
  "server",
  "service",
  "status",
  "undefined",
  "up",
  "welcome"
]);

/** Longest name taken from a health answer, longer strings are sentences and not names. */
const MAX_HEALTH_NAME_LENGTH = 40;
const MAX_NAME_LENGTH = 60;
const JSON_NAME_FIELDS = ["name", "service", "app", "title"] as const;

/** `@scope/tt-tracker` becomes `TT Tracker`: scope dropped, `-` and `_` to spaces, tokens up to three letters in capitals. */
export function humanizeName(raw: string): string {
  const withoutScope = raw.trim().replace(/^@[^/]+\//, "");

  return withoutScope
    .split(/[\s\-_]+/)
    .filter(Boolean)
    .map((token) => (/^[a-z]{1,3}$/i.test(token) ? token.toUpperCase() : token.charAt(0).toUpperCase() + token.slice(1)))
    .join(" ")
    .slice(0, MAX_NAME_LENGTH);
}

/**
 * The first candidate that gives a usable name wins, the list order is the priority. A Docker name is kept as it is
 * (the user chose it), everything else is made readable. Without a candidate the name is "Dienst auf Port N".
 */
export function pickServiceName(candidates: NameCandidate[], port: number): PickedName {
  for (const candidate of candidates) {
    const value = candidate.value?.trim();
    if (!value) continue;

    const name = candidate.source === "docker" ? value.slice(0, MAX_NAME_LENGTH) : humanizeName(value);
    if (!name || GENERIC_NAMES.has(name.toLowerCase())) continue;

    return { name, nameSource: candidate.source };
  }

  return { name: `Dienst auf Port ${port}`, nameSource: "port" };
}

/** `npm_package_name` and pm2's `name` from the NUL separated text of `/proc/<pid>/environ`. Every other key is dropped. */
export function parseEnvironName(environ: string): string | null {
  let name: string | null = null;

  for (const entry of environ.split("\0")) {
    const separator = entry.indexOf("=");
    if (separator < 0) continue;

    const key = entry.slice(0, separator);
    const value = entry.slice(separator + 1);

    if (key === "npm_package_name" && value) return value;
    if (key === "name" && value) name = value;
  }

  return name;
}

/** The service unit that runs a process, from the text of `/proc/<pid>/cgroup`. Generic units (user session, pm2) are skipped. */
export function parseSystemdUnit(cgroup: string): string | null {
  for (const line of cgroup.split("\n").reverse()) {
    const path = line.slice(line.indexOf(":", line.indexOf(":") + 1) + 1);
    const segments = path.split("/").reverse();

    for (const segment of segments) {
      if (!segment.endsWith(".service")) continue;

      const unit = segment.slice(0, -".service".length);
      if (unit && !isGenericUnit(unit)) return unit;
    }
  }

  return null;
}

function isGenericUnit(unit: string) {
  return /^(user|getty|session|init)(@|-|$)/.test(unit) || /^pm2-/.test(unit) || ["ssh", "sshd", "systemd"].includes(unit);
}

/**
 * The last folder of a path that says something: not `dist`, `src`, `home` and the like, not the user folder in
 * `/home/<user>` and not a bare version or date folder. A file name at the end is cut off first.
 */
export function nameFromPath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith("/")) return null;

  const segments = path.split("/").filter(Boolean);
  const last = segments[segments.length - 1];
  if (last && /\.[a-z0-9]{1,4}$/i.test(last)) segments.pop();

  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index];
    const isUserFolder = segments[index - 1]?.toLowerCase() === "home";

    if (isUserFolder || GENERIC_FOLDERS.has(segment.toLowerCase()) || /^[\d._-]+$/.test(segment)) continue;
    return segment;
  }

  return null;
}

/** The script a runtime was started with, for example `/home/k/tt/dist/main.js` out of `node /home/k/tt/dist/main.js`. */
export function scriptPathFromCommand(command: string): string | null {
  const parts = command.split(" ").slice(1);
  return parts.find((part) => part.startsWith("/") && !part.startsWith("--")) ?? null;
}

/** A name out of what a health or index page answered: a short JSON string field or the HTML title. */
export function nameFromHealthBody(text: string): string | null {
  const trimmed = text.trim();

  if (trimmed.startsWith("{")) {
    try {
      const body = JSON.parse(trimmed) as Record<string, unknown>;

      for (const field of JSON_NAME_FIELDS) {
        const value = body[field];
        if (typeof value === "string" && isShortName(value)) return value.trim();
      }
    } catch {
      return null;
    }

    return null;
  }

  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(trimmed)?.[1]?.trim();
  return title && isShortName(title) ? title : null;
}

function isShortName(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_HEALTH_NAME_LENGTH;
}
