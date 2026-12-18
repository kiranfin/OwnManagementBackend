import { randomInt } from "node:crypto";
import { hashAgentToken } from "./agent-token";

/** No 0/O, 1/I/L: the code is typed from a phone, 31 signs and 8 places give about 40 bits. */
export const CONNECT_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CONNECT_CODE_LENGTH = 8;

const CONNECT_CODE_PATTERN = new RegExp(`^[${CONNECT_CODE_ALPHABET}]{${CONNECT_CODE_LENGTH}}$`);

export function generateConnectCode(): string {
  let code = "";

  for (let index = 0; index < CONNECT_CODE_LENGTH; index += 1) {
    code += CONNECT_CODE_ALPHABET[randomInt(CONNECT_CODE_ALPHABET.length)];
  }

  return code;
}

/** Upper case without dashes and spaces, so "7kq4-mz2p" typed by hand and "7KQ4MZ2P" from the URL are the same code. */
export function normalizeConnectCode(raw: string): string {
  return raw.replace(/[\s-]+/g, "").toUpperCase();
}

export function isValidConnectCode(normalized: string): boolean {
  return CONNECT_CODE_PATTERN.test(normalized);
}

/** `7KQ4-MZ2P`, how the app shows the code. */
export function formatConnectCode(normalized: string): string {
  const half = CONNECT_CODE_LENGTH / 2;
  return `${normalized.slice(0, half)}-${normalized.slice(half)}`;
}

/** Only the hash is stored. The code is 40 random bits and lives for an hour, a fast hash is enough. */
export function hashConnectCode(normalized: string): string {
  return hashAgentToken(normalized);
}

/** What the user runs on the server. The code stays in the URL path so it can be typed by hand. */
export function connectCommand(baseUrl: string, normalized: string): string {
  return `curl -fsSL ${baseUrl}/api/agent/i/${normalized} | sudo bash`;
}
