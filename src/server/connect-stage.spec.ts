import { CONNECT_STAGES, ConnectEvent, ConnectStage, failReasonText, matchSource, nextStage } from "./connect-stage";

describe("nextStage", () => {
  const table: [ConnectStage, ConnectEvent, ConnectStage | null][] = [
    ["open", "fetched", "started"],
    ["failed", "fetched", "started"],
    ["started", "fetched", null],
    ["enrolled", "fetched", null],
    ["reporting", "fetched", null],
    ["open", "failed", "failed"],
    ["started", "failed", "failed"],
    ["failed", "failed", "failed"],
    ["enrolled", "failed", null],
    ["reporting", "failed", null],
    ["open", "enrolled", "enrolled"],
    ["started", "enrolled", "enrolled"],
    ["failed", "enrolled", "enrolled"],
    ["enrolled", "enrolled", null],
    ["reporting", "enrolled", null],
    ["enrolled", "reported", "reporting"],
    ["open", "reported", null],
    ["started", "reported", null],
    ["reporting", "reported", null]
  ];

  it.each(table)("%s + %s -> %s", (current, event, expected) => {
    expect(nextStage(current, event)).toBe(expected);
  });

  it("covers every stage with every event", () => {
    expect(table).toHaveLength(CONNECT_STAGES.length * 4 - 1);
  });
});

describe("failReasonText", () => {
  it("maps keys to German text, unknown keys to a generic one and nothing to nothing", () => {
    expect(failReasonText("no_systemd")).toBe("Kein systemd gefunden");
    expect(failReasonText("node_download")).toBe("Node konnte nicht geladen werden");
    expect(failReasonText("<script>")).toBe("Die Installation ist fehlgeschlagen");
    expect(failReasonText(null)).toBeNull();
  });
});

describe("matchSource", () => {
  it("compares the source with the public addresses the entered address pointed to", () => {
    expect(matchSource("203.0.113.7", ["203.0.113.7"])).toEqual({ from: "203.0.113.7", matches: true });
    expect(matchSource("::ffff:203.0.113.7", ["203.0.113.7"])).toEqual({ from: "203.0.113.7", matches: true });
    expect(matchSource("198.51.100.4", ["203.0.113.7", "203.0.113.8"])).toEqual({ from: "198.51.100.4", matches: false });
  });

  it("has nothing to say when there is nothing to compare", () => {
    expect(matchSource("198.51.100.4", [])).toBeNull();
    expect(matchSource("198.51.100.4", ["192.168.1.5"])).toBeNull();
    expect(matchSource(undefined, ["203.0.113.7"])).toBeNull();
  });
});
