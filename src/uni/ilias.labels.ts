import { IliasEntry } from "./ilias.mapper";

/** All entries of one ILIAS object (exercise, course, group or session). */
export type IliasObject = { entries: IliasEntry[]; objectKey: string; objectType: string; refId: string };

/** Groups the feed entries by the ILIAS object they link to, in the order the objects first appear. */
export function groupIliasObjects(entries: IliasEntry[]): IliasObject[] {
  const objects = new Map<string, IliasObject>();

  for (const entry of entries) {
    const object = objects.get(entry.objectKey);

    if (object) object.entries.push(entry);
    else objects.set(entry.objectKey, { entries: [entry], objectKey: entry.objectKey, objectType: entry.objectType, refId: entry.refId });
  }

  return [...objects.values()];
}

const terms = (count: number) => (count === 1 ? "1 Termin" : `${count} Terminen`);

function exerciseLabel(object: IliasObject): string {
  const deadlines = object.entries
    .filter((entry) => entry.dueAt)
    .sort((a, b) => (a.dueAt?.getTime() ?? 0) - (b.dueAt?.getTime() ?? 0));

  if (deadlines.length === 0) return `Übung mit ${terms(object.entries.length)}`;
  if (deadlines.length === 1) return `Übung: ${deadlines[0].title}`;

  return `Übung: ${deadlines[0].title} bis ${deadlines[deadlines.length - 1].title}`;
}

/** Name shown for an ILIAS object in the assign list. The feed has no course names, so they come from the entries. */
export function labelIliasObject(object: IliasObject): string {
  const [first] = object.entries;

  switch (object.objectType) {
    case "crs": {
      const bounds = object.entries.find((entry) => entry.kind === "COURSE_BOUNDS");
      return bounds ? bounds.title : `Kurs mit ${terms(object.entries.length)}`;
    }
    case "exc":
      return exerciseLabel(object);
    default:
      return first.title;
  }
}
