import { evaluateUnit, normalizeUnit, parseSystemctlShow } from "./check-systemd";

const SHOW = `LoadState=loaded
ActiveState=active
SubState=running
NRestarts=2
MemoryCurrent=104857600
ActiveEnterTimestampMonotonic=3600000000
`;

describe("normalizeUnit", () => {
  it("adds .service and rejects characters that do not belong in a unit name", () => {
    expect(normalizeUnit("minecraft")).toBe("minecraft.service");
    expect(normalizeUnit("nginx.service")).toBe("nginx.service");
    expect(normalizeUnit("backup.timer")).toBe("backup.timer");
    expect(normalizeUnit("getty@tty1")).toBe("getty@tty1.service");
    expect(normalizeUnit("a; rm -rf /")).toBeNull();
    expect(normalizeUnit("--help")).toBeNull();
    expect(normalizeUnit("")).toBeNull();
  });
});

describe("evaluateUnit", () => {
  it("reads restarts, memory and the start time of a running unit", () => {
    // Booted two hours ago, the unit started an hour after the boot, so one hour ago.
    const now = Date.parse("2026-12-18T12:00:00Z");
    const result = evaluateUnit(parseSystemctlShow(SHOW), now, 2 * 3600);

    expect(result).toMatchObject({ ok: true, reason: null, slow: false });
    expect(result.details).toEqual({ activeSince: "2026-12-18T11:00:00.000Z", memoryBytes: 104857600, restarts: 2 });
  });

  it("ignores counters systemd does not have", () => {
    const result = evaluateUnit(parseSystemctlShow("LoadState=loaded\nActiveState=active\nMemoryCurrent=18446744073709551615\nNRestarts=0\n"));

    expect(result.details).toEqual({ restarts: 0 });
  });

  it("maps a missing, failed, inactive and restarting unit", () => {
    expect(evaluateUnit(parseSystemctlShow("LoadState=not-found\nActiveState=inactive"))).toMatchObject({ ok: false, reason: "unit_missing" });
    expect(evaluateUnit(parseSystemctlShow("LoadState=loaded\nActiveState=failed"))).toMatchObject({ error: "Unit ist fehlgeschlagen", reason: "unit_failed" });
    expect(evaluateUnit(parseSystemctlShow("LoadState=loaded\nActiveState=inactive"))).toMatchObject({ error: "Unit ist nicht aktiv", reason: "unit_failed" });
    expect(evaluateUnit(parseSystemctlShow("LoadState=loaded\nActiveState=activating\nSubState=auto-restart"))).toMatchObject({
      error: "Unit startet nach einem Absturz neu",
      ok: false
    });
  });
});
