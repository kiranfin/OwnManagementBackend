import { colorForCourse, defaultAbbreviation } from "./uni-abbreviation";

describe("defaultAbbreviation", () => {
  it.each([
    ["Advanced Software Engineering", "ASE"],
    ["Moderne Internet-Technologien", "MIT"],
    ["Formale Sprachen und Berechenbarkeit", "FSB"],
    ["Komplexitätstheorie und Algorithmik", "KA"],
    ["Einführung in UNIX/Linux (LPIC-Essentials)", "EUL"],
    ["Optische Phänomene in Natur und Alltag", "OPNA"],
    ["Programmierung und Softwareentwicklung für die Praxis im Studium", "PSPI"]
  ])("turns %s into %s", (title, expected) => {
    expect(defaultAbbreviation(title)).toBe(expected);
  });

  it("falls back to the start of the title when only small words are left", () => {
    expect(defaultAbbreviation("In der")).toBe("INDE");
    expect(defaultAbbreviation("---")).toBe("UNI");
  });
});

describe("colorForCourse", () => {
  it("hands out the colors round robin", () => {
    expect([0, 1, 6, 7].map(colorForCourse)).toEqual(["BLUE", "PLUM", "GREEN", "BLUE"]);
  });
});
