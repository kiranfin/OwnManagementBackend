import { isSessionExpired } from "./sc-errors";
import { ScError } from "./sc-runner";

describe("isSessionExpired", () => {
  it("recognises codes that mean the login is gone", () => {
    expect(isSessionExpired(new ScError("x", 1, "not_authenticated"))).toBe(true);
    expect(isSessionExpired(new ScError("x", 1, "session_expired"))).toBe(true);
    expect(isSessionExpired(new ScError("x", 1, "login_required"))).toBe(true);
  });

  it("does not treat temporary problems as an expired login", () => {
    expect(isSessionExpired(new ScError("x", 30, "refresh_retryable"))).toBe(false);
    expect(isSessionExpired(new ScError("x", 1, "rate_limited"))).toBe(false);
    expect(isSessionExpired(new ScError("x", 1, null))).toBe(false);
    expect(isSessionExpired(new Error("boom"))).toBe(false);
  });
});
