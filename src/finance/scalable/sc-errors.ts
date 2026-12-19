import { ScError } from "./sc-runner";

const EXPIRED_CODE = /login|auth|session|token|expired|unauthori[sz]ed/i;
/** `refresh_retryable` and `rate_limited` are temporary, the session is still good. */
const TEMPORARY_CODE = /retryable|rate_limited/i;

/** The CLI says the login is gone (7 days over, 24 hours idle, access switched off in the profile). A person has to log in again. */
export function isSessionExpired(error: unknown): boolean {
  if (!(error instanceof ScError) || !error.code || TEMPORARY_CODE.test(error.code)) return false;

  return EXPIRED_CODE.test(error.code);
}
