import { ServiceCheck } from "@prisma/client";
import { failingSince, reasonOf, statusOf } from "./service-status";

let counter = 0;

function check(overrides: Partial<ServiceCheck>): ServiceCheck {
  counter += 1;
  return {
    checkedAt: new Date(Date.UTC(2026, 11, 16, 12, 0, 0) - counter * 60_000),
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

const enabled = { enabled: true };

describe("statusOf", () => {
  it("is paused when disabled, before anything else", () => {
    expect(statusOf({ enabled: false }, [check({})], false)).toBe("paused");
  });

  it("is unknown without checks or when the agent is gone", () => {
    expect(statusOf(enabled, [], true)).toBe("unknown");
    expect(statusOf(enabled, [check({})], false)).toBe("unknown");
  });

  it("reads online and slow from the newest check", () => {
    expect(statusOf(enabled, [check({})], true)).toBe("online");
    expect(statusOf(enabled, [check({ slow: true })], true)).toBe("slow");
  });

  it("needs two failures in a row, except for a missing process", () => {
    expect(statusOf(enabled, [check({ ok: false, reason: "timeout" }), check({})], true)).toBe("slow");
    expect(statusOf(enabled, [check({ ok: false, reason: "timeout" }), check({ ok: false, reason: "timeout" })], true)).toBe("offline");
    expect(statusOf(enabled, [check({ ok: false, reason: "process_missing" }), check({})], true)).toBe("offline");
  });
});

describe("reasonOf", () => {
  it("names the agent when it is gone and the failure otherwise", () => {
    expect(reasonOf("unknown", [check({})], false)).toBe("agent_offline");
    expect(reasonOf("offline", [check({ ok: false, reason: "refused" })], true)).toBe("refused");
    expect(reasonOf("online", [check({})], true)).toBeNull();
    expect(reasonOf("paused", [], false)).toBeNull();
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
