import { ReminderInput, expiryReminderDue, failureReminderDue } from "./finance-push";

const HOUR = 60 * 60 * 1000;
const now = new Date("2026-12-19T12:00:00Z");
const base: ReminderInput = { expiresAt: null, failingSince: null, failurePushedAt: null, kind: "SCALABLE", reminderSentAt: null, status: "OK" };

describe("expiryReminderDue", () => {
  it("is due once the session ends within a day", () => {
    expect(expiryReminderDue({ ...base, expiresAt: new Date(now.getTime() + 23 * HOUR) }, now)).toBe(true);
    expect(expiryReminderDue({ ...base, expiresAt: new Date(now.getTime() + 24 * HOUR) }, now)).toBe(true);
  });

  it("is not due earlier, after the end or when it was sent", () => {
    expect(expiryReminderDue({ ...base, expiresAt: new Date(now.getTime() + 25 * HOUR) }, now)).toBe(false);
    expect(expiryReminderDue({ ...base, expiresAt: new Date(now.getTime() - HOUR) }, now)).toBe(false);
    expect(expiryReminderDue({ ...base, expiresAt: new Date(now.getTime() + HOUR), reminderSentAt: now }, now)).toBe(false);
  });

  it("only applies to a working Scalable connection", () => {
    const soon = new Date(now.getTime() + HOUR);

    expect(expiryReminderDue({ ...base, expiresAt: soon, kind: "FINTS" }, now)).toBe(false);
    expect(expiryReminderDue({ ...base, expiresAt: soon, status: "EXPIRED" }, now)).toBe(false);
  });
});

describe("failureReminderDue", () => {
  it("is due after a day of failures, once", () => {
    const failing = { ...base, failingSince: new Date(now.getTime() - 25 * HOUR), status: "ERROR" as const };

    expect(failureReminderDue(failing, now)).toBe(true);
    expect(failureReminderDue({ ...failing, failurePushedAt: now }, now)).toBe(false);
  });

  it("waits for a full day and ignores connections that work", () => {
    expect(failureReminderDue({ ...base, failingSince: new Date(now.getTime() - 3 * HOUR), status: "ERROR" }, now)).toBe(false);
    expect(failureReminderDue({ ...base, failingSince: new Date(now.getTime() - 30 * HOUR), status: "OK" }, now)).toBe(false);
  });
});
