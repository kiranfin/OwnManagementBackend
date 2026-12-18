import { ServiceCheck } from "@prisma/client";
import { failingSince, reasonOf, restartsInLastHour, statusOf, warningOf } from "./service-status";

let counter = 0;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

function check(overrides: Partial<ServiceCheck>): ServiceCheck {
  counter += 1;
  return {
    checkedAt: new Date(NOW - counter * 60_000),
    details: null,
    error: null,
    id: `c${counter}`,
    latencyMs: 40,
    ok: true,
    processRunning: null,
    reason: null,
    serviceId: "svc",
    slow: false,
    statusCode: 200,
    ...overrides
  };
}

const enabled = { enabled: true, kind: "http", options: null };
const online = { online: true, version: "1.4.0" };
const gone = { online: false, version: "1.4.0" };

describe("statusOf", () => {
  it("is paused when disabled, before anything else", () => {
    expect(statusOf({ ...enabled, enabled: false }, [check({})], gone)).toBe("paused");
  });

  it("is unknown without checks or when the agent is gone", () => {
    expect(statusOf(enabled, [], online)).toBe("unknown");
    expect(statusOf(enabled, [check({})], gone)).toBe("unknown");
  });

  it("is unknown for a kind that an agent before 1.4.0 can not check", () => {
    const minecraft = { ...enabled, kind: "minecraft" };

    expect(statusOf(minecraft, [check({})], { online: true, version: "1.3.0" })).toBe("unknown");
    expect(statusOf(minecraft, [check({})], online)).toBe("online");
    expect(statusOf(enabled, [check({})], { online: true, version: "1.3.0" })).toBe("online");
  });

  it("reads online and slow from the newest check", () => {
    expect(statusOf(enabled, [check({})], online)).toBe("online");
    expect(statusOf(enabled, [check({ slow: true })], online)).toBe("slow");
  });

  it("shows a warning for an online service, before slow", () => {
    const soon = new Date(NOW + 3 * 24 * 60 * 60 * 1000).toISOString();

    expect(statusOf(enabled, [check({ details: { certExpiresAt: soon } })], online, NOW)).toBe("warning");
    expect(statusOf(enabled, [check({ details: { certExpiresAt: soon }, slow: true })], online, NOW)).toBe("warning");
  });

  it("needs two failures in a row, except for a missing process", () => {
    expect(statusOf(enabled, [check({ ok: false, reason: "timeout" }), check({})], online)).toBe("slow");
    expect(statusOf(enabled, [check({ ok: false, reason: "timeout" }), check({ ok: false, reason: "timeout" })], online)).toBe("offline");
    expect(statusOf(enabled, [check({ ok: false, reason: "process_missing" }), check({})], online)).toBe("offline");
  });

  it("never turns a failed check into a warning", () => {
    const soon = new Date(NOW + 24 * 60 * 60 * 1000).toISOString();

    expect(statusOf(enabled, [check({ details: { certExpiresAt: soon }, ok: false, reason: "http_status" }), check({ ok: false })], online, NOW)).toBe("offline");
  });
});

describe("warningOf", () => {
  const days = (count: number) => new Date(NOW + count * 24 * 60 * 60 * 1000).toISOString();

  it("warns before the certificate ends, by default 14 days ahead", () => {
    expect(warningOf(enabled, [check({ details: { certExpiresAt: days(10) } })], NOW)).toBe("cert_expiring");
    expect(warningOf(enabled, [check({ details: { certExpiresAt: days(20) } })], NOW)).toBeNull();
    expect(warningOf(enabled, [check({ details: { certExpiresAt: days(-1) } })], NOW)).toBe("cert_expiring");
  });

  it("takes the warning days from the options, and 0 turns it off", () => {
    const details = { certExpiresAt: days(20) };

    expect(warningOf({ kind: "http", options: { certWarnDays: 30 } }, [check({ details })], NOW)).toBe("cert_expiring");
    expect(warningOf({ kind: "http", options: { certWarnDays: 0 } }, [check({ details: { certExpiresAt: days(1) } })], NOW)).toBeNull();
  });

  it("calls a Minecraft server full when everybody who fits is on", () => {
    const minecraft = { kind: "minecraft", options: null };

    expect(warningOf(minecraft, [check({ details: { players: { max: 20, online: 20, sample: [] } } })], NOW)).toBe("full");
    expect(warningOf(minecraft, [check({ details: { players: { max: 20, online: 19, sample: [] } } })], NOW)).toBeNull();
    expect(warningOf(minecraft, [check({})], NOW)).toBeNull();
  });

  it("warns when a unit or container restarted more often than allowed in the last hour", () => {
    const unit = { kind: "systemd", options: null };
    const recent = [check({ details: { restarts: 9 } }), check({ details: { restarts: 7 } }), check({ details: { restarts: 5 } })];

    expect(warningOf(unit, recent, NOW)).toBe("restarting");
    expect(warningOf({ kind: "docker", options: { restartWarnPerHour: 10 } }, recent, NOW)).toBeNull();
  });

  it("does not warn for a port check", () => {
    expect(warningOf({ kind: "tcp", options: null }, [check({})], NOW)).toBeNull();
  });
});

describe("restartsInLastHour", () => {
  it("counts the growth inside the hour only, and a reset counter as none", () => {
    const old = check({ checkedAt: new Date(NOW - 2 * 60 * 60 * 1000), details: { restarts: 0 } });

    expect(restartsInLastHour([check({ details: { restarts: 6 } }), check({ details: { restarts: 4 } }), old], NOW)).toBe(2);
    expect(restartsInLastHour([check({ details: { restarts: 0 } }), check({ details: { restarts: 5 } })], NOW)).toBe(0);
    expect(restartsInLastHour([check({ details: { restarts: 3 } })], NOW)).toBe(0);
    expect(restartsInLastHour([check({})], NOW)).toBe(0);
  });
});

describe("reasonOf", () => {
  it("names the agent when it is gone or too old, and the failure otherwise", () => {
    expect(reasonOf("unknown", [check({})], gone, "http")).toBe("agent_offline");
    expect(reasonOf("unknown", [check({})], { online: true, version: "1.3.0" }, "tcp")).toBe("agent_outdated");
    expect(reasonOf("online", [check({})], { online: true, version: "1.3.0" }, "http")).toBeNull();
    expect(reasonOf("offline", [check({ ok: false, reason: "refused" })], online, "http")).toBe("refused");
    expect(reasonOf("online", [check({})], online, "http")).toBeNull();
    expect(reasonOf("paused", [], gone, "http")).toBeNull();
  });
});

describe("failingSince", () => {
  it("is the first check of the current failure streak", () => {
    const newest = check({ ok: false });
    const older = check({ ok: false });
    const recent = [newest, older, check({})];

    expect(failingSince(recent)).toBe(older.checkedAt.toISOString());
    expect(failingSince([check({})])).toBeNull();
  });
});
