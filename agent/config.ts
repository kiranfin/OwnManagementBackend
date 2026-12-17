import { readFileSync } from "node:fs";

const DEFAULT_ENV_FILE = "/etc/om-agent/agent.env";

/** http(s) address of the backend, with an optional path prefix when a reverse proxy serves it under one. No query or fragment. */
export const BACKEND_URL_PATTERN = /^https?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i;

export type AgentSettings = {
  /** Address of the backend without `/api`, for example https://api.example.com or https://example.com/ownmanagement. */
  url: string;
  token: string;
  /** Optional Docker socket path or http:// address of a socket proxy, for container discovery. */
  dockerHost: string | undefined;
};

/** `KEY=value` lines, `#` starts a comment, values may be wrapped in quotes. */
export function parseEnvFile(text: string): Record<string, string> {
  const values: Record<string, string> = {};

  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || line.trim().startsWith("#")) continue;
    values[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
  }

  return values;
}

/** Where the settings live: `OM_AGENT_ENV` for tests and local runs, else the file the installer writes. */
export function settingsPath(): string {
  return process.env.OM_AGENT_ENV ?? DEFAULT_ENV_FILE;
}

/** Reads the settings the installer wrote. Throws with a message that says what to fix. */
export function loadSettings(path = settingsPath()): AgentSettings {
  let values: Record<string, string>;

  try {
    values = parseEnvFile(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }

  const url = values.OM_URL?.replace(/\/+$/, "");
  if (!url || !BACKEND_URL_PATTERN.test(url)) throw new Error(`OM_URL in ${path} must look like https://example.com or https://example.com/prefix`);
  if (!values.OM_TOKEN) throw new Error(`OM_TOKEN is missing in ${path}`);

  return { dockerHost: values.DOCKER_HOST || undefined, token: values.OM_TOKEN, url };
}
