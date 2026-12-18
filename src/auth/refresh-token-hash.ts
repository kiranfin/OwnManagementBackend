import { createHash, timingSafeEqual } from "crypto";
import { compare } from "bcryptjs";

/** bcrypt hashes start with this prefix ($2a$, $2b$, $2y$), the sha256 hex digests we store now never do. */
const BCRYPT_PREFIX = "$2";

/**
 * What is stored for a refresh token. A refresh token is a long random JWT, so a fast hash is enough: bcrypt adds
 * nothing for it, blocks the event loop for about 170 ms (pure JavaScript) and only reads the first 72 bytes, which
 * are the same for every refresh token of a user.
 */
export function hashRefreshToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Whether `token` is the one that `stored` was made from. A value from before the switch (bcrypt) is compared once
 * the old way so nobody is logged out; the next refresh stores the sha256 of the new token.
 */
export async function matchesRefreshToken(token: string, stored: string) {
  if (stored.startsWith(BCRYPT_PREFIX)) return compare(token, stored);

  const expected = Buffer.from(stored);
  const actual = Buffer.from(hashRefreshToken(token));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
