import { parseStudyOverview } from "./study-overview.parser";

const LECTURE = { date: null, id: "ase-v01", number: 1, position: 0.5, readAt: null, readingMinutes: 12, title: "Einführung" };
const SUBJECT = { examDate: "2027-03-09", id: "ase", lectures: [LECTURE], title: "ASE" };
const answer = (changes: object = {}) => JSON.stringify({ progressAt: 1_797_950_000_000, subjects: [SUBJECT], version: 1, ...changes });
const code = (body: string) => {
  try {
    parseStudyOverview(body);
    return null;
  } catch (error) {
    return (error as { code: string }).code;
  }
};

describe("parseStudyOverview", () => {
  it("reads subjects and lectures and ignores unknown fields", () => {
    const overview = parseStudyOverview(answer({ extra: true }));

    expect(overview).toEqual({
      dropped: 0,
      progressAt: new Date(1_797_950_000_000),
      subjects: [
        {
          examDate: "2027-03-09",
          lectures: [{ date: null, number: 1, position: 0.5, readAt: null, readingMinutes: 12, remoteId: "ase-v01", title: "Einführung" }],
          position: 0,
          remoteId: "ase",
          title: "ASE"
        }
      ]
    });
  });

  it("leaves broken and doubled lectures out and counts them", () => {
    const broken = [
      { ...LECTURE, id: "" },
      { ...LECTURE, id: "b", position: 1.5 },
      { ...LECTURE, id: "c", date: "2027-02-30" },
      { ...LECTURE, id: "d", readAt: "yesterday" },
      { ...LECTURE, title: "Doubled" },
      null
    ];
    const overview = parseStudyOverview(answer({ subjects: [{ ...SUBJECT, lectures: [LECTURE, ...broken] }] }));

    expect(overview.dropped).toBe(6);
    expect(overview.subjects[0].lectures.map((lecture) => lecture.title)).toEqual(["Einführung"]);
  });

  it("keeps a missing reading state apart", () => {
    expect(parseStudyOverview(answer({ progressAt: null })).progressAt).toBeNull();
  });

  it("refuses answers it cannot trust", () => {
    expect(code("<html>")).toBe("invalid");
    expect(code("[]")).toBe("invalid");
    expect(code(answer({ subjects: "none" }))).toBe("invalid");
    expect(code(answer({ progressAt: undefined }))).toBe("invalid");
    expect(code(answer({ subjects: [{ ...SUBJECT, title: 5 }] }))).toBe("invalid");
    expect(code(answer({ version: 2 }))).toBe("outdated");
  });
});
