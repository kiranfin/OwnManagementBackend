import { EnrollRateLimit } from "./enroll-rate-limit";

describe("EnrollRateLimit", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-17T12:00:00Z"));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("allows 20 tries and refuses the 21st", () => {
    const limit = new EnrollRateLimit();

    for (let index = 0; index < 20; index += 1) limit.consume("1.1.1.1");

    expect(() => limit.consume("1.1.1.1")).toThrow("Zu viele Versuche");
  });

  it("counts every address on its own", () => {
    const limit = new EnrollRateLimit();

    for (let index = 0; index < 20; index += 1) limit.consume("1.1.1.1");

    expect(() => limit.consume("2.2.2.2")).not.toThrow();
  });

  it("starts a new window after ten minutes", () => {
    const limit = new EnrollRateLimit();

    for (let index = 0; index < 20; index += 1) limit.consume("1.1.1.1");
    expect(() => limit.consume("1.1.1.1")).toThrow();
    jest.advanceTimersByTime(10 * 60 * 1000 + 1);

    expect(() => limit.consume("1.1.1.1")).not.toThrow();
  });
});
