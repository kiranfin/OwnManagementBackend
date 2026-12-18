import { LiveHubService, LiveSocket } from "./live-hub.service";

function socket(readyState = 1) {
  const sent: string[] = [];
  const live: LiveSocket = { readyState, send: (data) => void sent.push(data) };
  return { live, sent };
}

describe("LiveHubService", () => {
  it("sends an event to every open socket of that user only", () => {
    const hub = new LiveHubService();
    const first = socket();
    const second = socket();
    const other = socket();
    hub.add("u1", first.live);
    hub.add("u1", second.live);
    hub.add("u2", other.live);

    expect(hub.send("u1", { type: "ping", value: 1 })).toBe(2);

    expect(first.sent).toEqual(['{"type":"ping","value":1}']);
    expect(second.sent).toHaveLength(1);
    expect(other.sent).toEqual([]);
  });

  it("skips sockets that are closing and forgets removed ones", () => {
    const hub = new LiveHubService();
    const closing = socket(2);
    const open = socket();
    hub.add("u1", closing.live);
    hub.add("u1", open.live);

    expect(hub.send("u1", { type: "x" })).toBe(1);
    expect(closing.sent).toEqual([]);

    hub.remove("u1", open.live);
    hub.remove("u1", closing.live);
    expect(hub.hasSockets("u1")).toBe(false);
    expect(hub.send("u1", { type: "x" })).toBe(0);
  });
});
