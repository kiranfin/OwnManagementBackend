import { Server } from "@prisma/client";
import { EMPTY_COUNTS, toServerView } from "./server-view";

const now = Date.UTC(2026, 11, 16, 12, 0, 0);

function row(overrides: Partial<Server> = {}): Server {
  return {
    address: null,
    agentId: "a1",
    agentVersion: "1.0.0",
    color: "teal",
    connectCodeId: null,
    createdAt: new Date(now),
    id: "s1",
    info: null,
    lastSeenAt: new Date(now - 10_000),
    location: "Nuremberg",
    name: "Home",
    provider: "Hetzner",
    short: "HM",
    sortOrder: 0,
    trafficInBytes: BigInt(1500),
    trafficMonth: "2026-12",
    trafficOutBytes: BigInt(250),
    updatedAt: new Date(now),
    userId: "u1",
    ...overrides
  };
}

describe("toServerView", () => {
  it("turns the row into plain numbers and never leaks the token hash", () => {
    const view = toServerView(row(), null, EMPTY_COUNTS, "1.0.0", false, now);

    expect(view.traffic).toEqual({ inBytes: 1500, month: "2026-12", outBytes: 250 });
    expect(view.agent).toEqual({ lastSeenAt: new Date(now - 10_000).toISOString(), outdated: false, sharedWithOtherAccounts: false, state: "online", version: "1.0.0" });
    expect(JSON.stringify(view)).not.toContain("hash");
  });

  it("says that the agent is shared without telling with whom", () => {
    expect(toServerView(row(), null, EMPTY_COUNTS, "1.0.0", true, now).agent.sharedWithOtherAccounts).toBe(true);
  });

  it("knows waiting, stale and outdated agents", () => {
    expect(toServerView(row({ agentVersion: null, lastSeenAt: null }), null, EMPTY_COUNTS, "1.0.0", false, now).agent.state).toBe("waiting");

    const stale = toServerView(row({ lastSeenAt: new Date(now - 4 * 60_000) }), null, EMPTY_COUNTS, "1.1.0", false, now).agent;
    expect(stale.state).toBe("stale");
    expect(stale.outdated).toBe(true);
  });
});
