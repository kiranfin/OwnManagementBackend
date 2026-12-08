import { createHash, randomInt } from "crypto";

/** No 0/O, 1/I/L so a code can be read out loud or typed from a screenshot without mistakes. */
export const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 6;

const INVITE_CODE_PATTERN = new RegExp(`^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`);

export function generateInviteCode(): string {
  let code = "";

  for (let index = 0; index < INVITE_CODE_LENGTH; index += 1) {
    code += INVITE_CODE_ALPHABET[randomInt(INVITE_CODE_ALPHABET.length)];
  }

  return code;
}

/** Upper case and trimmed, so "abc 123" typed by hand and "ABC123" from the link give the same hash. */
export function normalizeInviteCode(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

export function isValidInviteCode(normalized: string): boolean {
  return INVITE_CODE_PATTERN.test(normalized);
}

/** Only the hash is stored, the code is shown once when it is created. */
export function hashInviteCode(normalized: string): string {
  return createHash("sha256").update(normalized).digest("hex");
}

export function buildInviteLink(code: string): string {
  return `ownmanagement://haushalt/beitreten/${code}`;
}
