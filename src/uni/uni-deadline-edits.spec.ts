import { editsImportedDeadline } from "./uni-deadline-edits";

const due = new Date("2026-12-20T22:59:00Z");
const imported = { endAt: due, externalKey: "ilias:123", startAt: due, title: "Blatt 4" };

describe("editsImportedDeadline", () => {
  it("is true when the title or the due time of an imported deadline changes", () => {
    expect(editsImportedDeadline(imported, { title: "Blatt 4 (verschoben)" })).toBe(true);
    expect(editsImportedDeadline(imported, { endAt: "2026-12-21T22:59:00Z" })).toBe(true);
    expect(editsImportedDeadline(imported, { startAt: null })).toBe(true);
  });

  it("is false when the request sends the stored values again", () => {
    expect(editsImportedDeadline(imported, { endAt: "2026-12-20T22:59:00.000Z", startAt: "2026-12-20T22:59:00Z", title: "Blatt 4" })).toBe(false);
  });

  it("counts an exam todo like an imported deadline", () => {
    expect(editsImportedDeadline({ ...imported, externalKey: "exam:campus-1" }, { title: "Mein Titel" })).toBe(true);
  });

  it("is false for other fields and for todos that do not come from ILIAS", () => {
    expect(editsImportedDeadline(imported, {})).toBe(false);
    expect(editsImportedDeadline({ ...imported, externalKey: null }, { title: "Anders" })).toBe(false);
  });
});
