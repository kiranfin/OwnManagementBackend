import { normalizeTitle } from "./uni-title";

describe("normalizeTitle", () => {
  it("lets the C@MPUS and ILIAS spellings of a course meet", () => {
    expect(normalizeTitle("Advanced Software Engineering (Vorlesung und Übung)")).toBe("advanced software engineering");
    expect(normalizeTitle("Komplexitätstheorie und Algorithmik [Vorlesung]")).toBe("komplexitätstheorie und algorithmik");
    expect(normalizeTitle("Komplexitätstheorie und Algorithmik (Prüfung)")).toBe("komplexitätstheorie und algorithmik");
  });

  it("drops punctuation and collapses spaces", () => {
    expect(normalizeTitle("Moderne  Internet-Technologien: Seminar")).toBe("moderne internet technologien seminar");
  });
});
