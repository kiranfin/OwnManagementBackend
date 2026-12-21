import { SleepSource } from "@prisma/client";
import { nightProblem, NightClaim, shouldWriteNight } from "./sleep-merge";

const claim = (overrides: Partial<NightClaim> = {}): NightClaim => ({ clientId: "a", corrected: false, ignored: false, source: SleepSource.PHONE, ...overrides });

describe("shouldWriteNight", () => {
  it("writes a night that does not exist yet", () => {
    expect(shouldWriteNight(null, claim())).toBe(true);
  });

  it("lets a newer estimate replace an older estimate", () => {
    expect(shouldWriteNight(claim(), claim({ clientId: "b" }))).toBe(true);
  });

  it("never replaces a corrected or ignored night with an estimate", () => {
    expect(shouldWriteNight(claim({ corrected: true }), claim({ clientId: "b" }))).toBe(false);
    expect(shouldWriteNight(claim({ ignored: true }), claim({ clientId: "b" }))).toBe(false);
  });

  it("lets a correction replace anything", () => {
    expect(shouldWriteNight(claim({ corrected: true }), claim({ clientId: "b", corrected: true, source: SleepSource.MANUAL }))).toBe(true);
    expect(shouldWriteNight(claim({ source: SleepSource.HEALTH_CONNECT }), claim({ clientId: "b", ignored: true }))).toBe(true);
  });

  it("keeps a Health Connect night against a phone estimate, not the other way round", () => {
    expect(shouldWriteNight(claim({ source: SleepSource.HEALTH_CONNECT }), claim({ clientId: "b" }))).toBe(false);
    expect(shouldWriteNight(claim(), claim({ clientId: "b", source: SleepSource.HEALTH_CONNECT }))).toBe(true);
  });

  it("ignores a replay of the same write", () => {
    expect(shouldWriteNight(claim(), claim())).toBe(false);
  });
});

describe("nightProblem", () => {
  const night = { asleepMin: 420, awakeMin: 20, bedAt: new Date("2026-12-20T22:30:00Z"), wakeAt: new Date("2026-12-21T06:00:00Z") };

  it("accepts a normal night", () => {
    expect(nightProblem("2026-12-21", night)).toBeNull();
  });

  it("rejects a night that ends before it starts or is too long", () => {
    expect(nightProblem("2026-12-21", { ...night, wakeAt: night.bedAt })).toMatch(/nach dem Einschlafen/);
    expect(nightProblem("2026-12-21", { ...night, bedAt: new Date("2026-12-20T05:00:00Z") })).toMatch(/20 Stunden/);
  });

  it("rejects more sleep and wake time than the night holds", () => {
    expect(nightProblem("2026-12-21", { ...night, asleepMin: 480 })).toMatch(/passen nicht/);
  });

  it("rejects a night far from its day", () => {
    expect(nightProblem("2026-12-01", night)).toMatch(/Tag/);
  });
});
