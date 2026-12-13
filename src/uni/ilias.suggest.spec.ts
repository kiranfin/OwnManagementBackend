import { mapCampusEvent } from "./campus.mapper";
import { readFixture } from "./fixtures/read-fixture";
import { parseIcs } from "./ics.parser";
import { groupIliasObjects, IliasObject } from "./ilias.labels";
import { classifyIliasEvent } from "./ilias.mapper";
import { suggestCourse, suggestCourses, SuggestCampusEvent, SuggestCourse } from "./ilias.suggest";

const ASE = "advanced software engineering";
const KTA = "komplexitätstheorie und algorithmik";
const MIT = "moderne internet technologien";
const LINUX = "einführung in unix linux lpic essentials";

/** The sample feeds with the normalized title as course id, so the tests can name the courses. */
const campus = parseIcs(readFixture("campus.sample.ics")).events.map(mapCampusEvent);
const campusEvents: SuggestCampusEvent[] = campus.map((event) => ({ ...event, courseId: event.normTitle }));
const courses: SuggestCourse[] = [...new Set(campus.map((event) => event.normTitle))].map((id) => ({ id, normTitle: id }));
const objects: IliasObject[] = groupIliasObjects(
  parseIcs(readFixture("ilias.sample.ics")).events.flatMap((event) => classifyIliasEvent(event) ?? [])
);

const objectOf = (key: string): IliasObject => {
  const object = objects.find((item) => item.objectKey === key);
  if (!object) throw new Error(`no object ${key}`);

  return object;
};

const suggest = (key: string, assigned: Array<[string, string]> = []) =>
  suggestCourse(objectOf(key), campusEvents, courses, new Map(assigned));

describe("suggestCourse", () => {
  it("is sure about a course whose title matches a C@MPUS course", () => {
    expect(suggest("crs:4554866")).toEqual({ courseId: ASE, level: "SURE" });
    expect(suggest("crs:4553345")).toEqual({ courseId: KTA, level: "SURE" });
  });

  it("is sure about a course whose meeting lies inside a C@MPUS date", () => {
    expect(suggest("crs:4554745")).toEqual({ courseId: MIT, level: "SURE" });
  });

  it("is sure about sessions that lie inside the dates of one course", () => {
    for (const key of ["sess:4649675", "sess:4649676", "sess:4649677"]) {
      expect(suggest(key)).toEqual({ courseId: LINUX, level: "SURE" });
    }
  });

  it("does not match a group by its registration window or an exercise by its deadlines", () => {
    expect(suggest("grp:4636911")).toBeNull();
    expect(suggest("exc:4663205")).toBeNull();
    expect(suggest("exc:4673045")).toBeNull();
  });

  it("knows nothing about an old course", () => {
    expect(suggest("crs:1035045")).toBeNull();
  });

  it("guesses the second exercise by elimination once the first one is assigned", () => {
    expect(suggest("exc:4673045", [["exc:4663205", KTA]])).toEqual({ courseId: ASE, level: "GUESS" });
    expect(suggest("exc:4663205", [["exc:4673045", ASE]])).toEqual({ courseId: KTA, level: "GUESS" });
  });

  it("ignores its own assignment when it looks for the remaining course", () => {
    expect(suggest("exc:4673045", [["exc:4673045", ASE], ["exc:4663205", KTA]])).toEqual({ courseId: ASE, level: "GUESS" });
  });

  it("guesses seminar work by keyword, for the seminar whose course is known", () => {
    const assigned: Array<[string, string]> = [["crs:4554745", MIT]];

    expect(suggest("exc:4611311", assigned)).toEqual({ courseId: MIT, level: "GUESS" });
    expect(suggest("exc:4611317", assigned)).toEqual({ courseId: MIT, level: "GUESS" });
  });

  it("does not choose between two seminars when none has a known ILIAS course", () => {
    expect(suggest("exc:4611311")).toBeNull();
  });

  it("takes the only seminar when there is just one", () => {
    const onlyMit = campusEvents.filter((event) => event.courseId !== LINUX);

    expect(suggestCourse(objectOf("exc:4611311"), onlyMit, courses, new Map())).toEqual({ courseId: MIT, level: "GUESS" });
  });

  it("does not match a short or empty name", () => {
    const tiny: SuggestCourse[] = [{ id: "x", normTitle: "ab" }];

    expect(suggestCourse(objectOf("crs:4554866"), [], tiny, new Map())).toBeNull();
  });

  it("does not choose between two courses that both match the name", () => {
    const twins: SuggestCourse[] = [
      { id: "a", normTitle: "advanced software engineering" },
      { id: "b", normTitle: "advanced software engineering lab" }
    ];

    expect(suggestCourse(objectOf("crs:4554866"), [], twins, new Map())).toBeNull();
  });
});

describe("suggestCourses", () => {
  it("lets the courses found sure help the seminar exercises in the same pass", () => {
    const result = suggestCourses(objects, campusEvents, courses, new Map());

    expect(result.get("crs:4554745")).toEqual({ courseId: MIT, level: "SURE" });
    expect(result.get("exc:4611311")).toEqual({ courseId: MIT, level: "GUESS" });
    expect(result.get("exc:4663205")).toBeNull();
    expect(result.get("sess:4649676")).toEqual({ courseId: LINUX, level: "SURE" });
    expect(result.size).toBe(objects.length);
  });

  it("counts what the user assigned, but not a guess", () => {
    const result = suggestCourses(objects, campusEvents, courses, new Map([["exc:4663205", KTA]]));

    expect(result.get("exc:4673045")).toEqual({ courseId: ASE, level: "GUESS" });
    expect(result.get("exc:4611311")).toEqual({ courseId: MIT, level: "GUESS" });
  });
});
