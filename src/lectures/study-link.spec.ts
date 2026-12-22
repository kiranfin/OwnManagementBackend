import { normalizeTitle } from "../uni/uni-title";
import { defaultMode, LinkCourse, matchCourse } from "./study-link";

const course = (id: string, title: string, merged: string[] = []): LinkCourse => ({
  id,
  mergedNormTitles: merged.map(normalizeTitle),
  normTitle: normalizeTitle(title)
});
const COURSES = [
  course("ase", "Advanced Software Engineering"),
  course("kta", "Komplexitätstheorie und Algorithmik"),
  course("linux", "Einführung in UNIX/Linux (LPIC-Essentials)"),
  course("optik", "Optische Phänomene in Natur und Alltag"),
  course("web", "Moderne Internet-Technologien", ["Webtechnik"])
];
const match = (title: string, courses = COURSES) => matchCourse(normalizeTitle(title), courses);

describe("matchCourse", () => {
  it("finds the course with the same title, also a merged one", () => {
    expect(match("Advanced Software Engineering")).toBe("ase");
    expect(match("Webtechnik")).toBe("web");
  });

  it("finds a title that contains the other one", () => {
    expect(match("Theo 3: Komplexitätstheorie und Algorithmik")).toBe("kta");
    expect(match("Linux SQ: Einführung in UNIX/Linux (LPIC Essentials)")).toBe("linux");
    expect(match("Optische Phänomene")).toBe("optik");
  });

  it("leaves unclear and short titles unlinked", () => {
    const twins = [course("one", "Analysis 1"), course("two", "Analysis 2")];

    expect(match("Analysis", twins)).toBeNull();
    expect(match("Theo")).toBeNull();
    expect(match("Datenbanken")).toBeNull();
  });
});

describe("defaultMode", () => {
  it("counts onto dates unless more than two lectures are ahead of them", () => {
    expect(defaultMode(10, 10)).toBe("DATES");
    expect(defaultMode(10, 11)).toBe("DATES");
    expect(defaultMode(12, 10)).toBe("DATES");
    expect(defaultMode(13, 10)).toBe("UNDATED");
  });
});
