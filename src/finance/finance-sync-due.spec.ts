import { FinanceConnectionKind, FinanceConnectionStatus } from "@prisma/client";
import { isDue } from "./finance-sync-due";

const now = new Date("2026-12-19T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60 * 1000);
const ok = FinanceConnectionStatus.OK;

describe("isDue", () => {
  it("reads Scalable every 45 minutes", () => {
    expect(isDue({ kind: FinanceConnectionKind.SCALABLE, lastAttemptAt: minutesAgo(44), status: ok }, now)).toBe(false);
    expect(isDue({ kind: FinanceConnectionKind.SCALABLE, lastAttemptAt: minutesAgo(45), status: ok }, now)).toBe(true);
  });

  it("reads a bank every 6 hours", () => {
    expect(isDue({ kind: FinanceConnectionKind.FINTS, lastAttemptAt: minutesAgo(359), status: ok }, now)).toBe(false);
    expect(isDue({ kind: FinanceConnectionKind.FINTS, lastAttemptAt: minutesAgo(360), status: ok }, now)).toBe(true);
  });

  it("reads a connection that was never read", () => {
    expect(isDue({ kind: FinanceConnectionKind.FINTS, lastAttemptAt: null, status: ok }, now)).toBe(true);
  });

  it("retries a failing connection at the normal pace", () => {
    expect(isDue({ kind: FinanceConnectionKind.SCALABLE, lastAttemptAt: minutesAgo(10), status: FinanceConnectionStatus.ERROR }, now)).toBe(false);
    expect(isDue({ kind: FinanceConnectionKind.SCALABLE, lastAttemptAt: minutesAgo(50), status: FinanceConnectionStatus.ERROR }, now)).toBe(true);
  });

  it("leaves a connection alone that waits for the person", () => {
    expect(isDue({ kind: FinanceConnectionKind.FINTS, lastAttemptAt: null, status: FinanceConnectionStatus.NEEDS_APPROVAL }, now)).toBe(false);
    expect(isDue({ kind: FinanceConnectionKind.SCALABLE, lastAttemptAt: null, status: FinanceConnectionStatus.EXPIRED }, now)).toBe(false);
  });
});
