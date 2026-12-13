import { dueLabel, newDeadlinesPush, syncProblemPush } from "./uni-push";

describe("uni push messages", () => {
  it("writes the weekday and the time on the university clock", () => {
    expect(dueLabel(new Date("2026-12-20T22:59:00Z"))).toBe("So 23:59");
    expect(dueLabel(new Date("2026-10-18T21:59:00Z"))).toBe("So 23:59");
  });

  it("names one deadline with course and due time", () => {
    const push = newDeadlinesPush([{ abbreviation: "KA", dueAt: new Date("2026-12-20T22:59:00Z"), title: "Blatt 6" }]);

    expect(push).toEqual({ body: "Blatt 6, KA, So 23:59", data: { module: "uni" }, title: "Neue Abgabe" });
  });

  it("skips the course when the deadline has none", () => {
    expect(newDeadlinesPush([{ abbreviation: null, dueAt: new Date("2026-12-20T22:59:00Z"), title: "Blatt 6" }]).body).toBe("Blatt 6, So 23:59");
  });

  it("counts several deadlines", () => {
    const due = new Date("2026-12-20T22:59:00Z");
    const push = newDeadlinesPush([1, 2, 3, 4].map((n) => ({ abbreviation: null, dueAt: due, title: `Blatt ${n}` })));

    expect(push.title).toBe("4 neue Abgaben");
    expect(push.body).toBe("Blatt 1, Blatt 2 und 2 weitere");
  });

  it("names the failing source", () => {
    expect(syncProblemPush("ILIAS")).toEqual({ body: "ILIAS ist seit gestern nicht erreichbar", data: { module: "uni" }, title: "Uni Sync klappt nicht" });
  });
});
