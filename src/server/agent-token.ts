import { createHash, randomBytes } from "node:crypto";

const TOKEN_BYTES = 32;

/** A new agent token. Only its hash is stored, so the plain value can be shown exactly once. */
export function generateAgentToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** The token is 256 random bits, so a fast hash is enough: there is nothing to brute force. */
export function hashAgentToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Token of an `Authorization: Bearer <token>` header, null when the header is missing or malformed. */
export function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  return match ? match[1] : null;
}
