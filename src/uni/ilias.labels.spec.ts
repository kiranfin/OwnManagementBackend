import { readFixture } from "./fixtures/read-fixture";
import { parseIcs } from "./ics.parser";
import { groupIliasObjects, IliasObject, labelIliasObject } from "./ilias.labels";
import { classifyIliasEvent } from "./ilias.mapper";

const objects = (): IliasObject[] =>
  groupIliasObjects(parseIcs(readFixture("ilias.sample.ics")).events.flatMap((event) => classifyIliasEvent(event) ?? []));

const labelOf = (key: string) => {
  const object = objects().find((item) => item.objectKey === key);
  if (!object) throw new Error(`no object ${key}`);

  return labelIliasObject(object);
};

describe("groupIliasObjects", () => {
  it("collects the entries of each object", () => {
    const found = objects();

    expect(found).toHaveLength(12);
    expect(found.find((object) => object.objectKey === "exc:4663205")?.entries).toHaveLength(6);
  });
});

describe("labelIliasObject", () => {
  it("names a course after its (Kurs startet) entry", () => {
    expect(labelOf("crs:4554866")).toBe("Advanced Software Engineering (Vorlesung und Übung)");
  });

  it("counts the dates of a course without a start entry", () => {
    expect(labelOf("crs:4554745")).toBe("Kurs mit 5 Terminen");
    expect(labelOf("crs:1035045")).toBe("Kurs mit 1 Termin");
  });

  it("names an exercise by its first and last deadline", () => {
    expect(labelOf("exc:4663205")).toBe("Übung: Blatt 0 bis Blatt 5");
    expect(labelOf("exc:4673045")).toBe("Übung: Übungsblatt 1 bis Übungsblatt 4");
  });

  it("names an exercise with one deadline after it", () => {
    expect(labelOf("exc:4611311")).toBe("Übung: Seminararbeit");
  });

  it("names a session after its topic and a group after its title", () => {
    expect(labelOf("sess:4649676")).toBe("Übung 02");
    expect(labelOf("grp:4636911")).toBe("Gruppe 10");
  });
});
