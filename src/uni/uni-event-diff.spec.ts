import { diffEvents, sameInstant } from "./uni-event-diff";

type Row = { startAt: Date; title: string; uid: string };

const NOW = new Date("2026-12-14T12:00:00Z");
const row = (uid: string, day: string, title = uid): Row => ({ startAt: new Date(`${day}T10:00:00Z`), title, uid });
const stored = (uid: string, day: string, title = uid) => ({ ...row(uid, day, title), id: `id-${uid}` });
const changed = (a: Row, b: Row) => a.title !== b.title || !sameInstant(a.startAt, b.startAt);

describe("diffEvents", () => {
  it("creates what is new and updates what changed", () => {
    const diff = diffEvents([stored("a", "2026-12-15"), stored("b", "2026-12-16")], [row("a", "2026-12-15"), row("b", "2026-12-17"), row("c", "2026-12-18")], changed, NOW);

    expect(diff.create.map((event) => event.uid)).toEqual(["c"]);
    expect(diff.update).toEqual([{ data: row("b", "2026-12-17"), id: "id-b" }]);
    expect(diff.remove).toEqual([]);
  });

  it("removes a vanished future event but keeps a past one", () => {
    const diff = diffEvents([stored("past", "2026-12-01"), stored("future", "2026-12-20")], [], changed, NOW);

    expect(diff.remove).toEqual(["id-future"]);
  });

  it("changes nothing when nothing changed", () => {
    const diff = diffEvents([stored("a", "2026-12-15")], [row("a", "2026-12-15")], changed, NOW);

    expect(diff).toEqual({ create: [], remove: [], update: [] });
  });
});
