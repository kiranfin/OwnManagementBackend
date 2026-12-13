import { IncomingDeadline, planDeadlines, StoredDeadline } from "./uni-deadlines.sync";

const NOW = new Date("2026-12-14T10:00:00Z");
const CUTOFF = new Date("2026-11-30T10:00:00Z");
const DUE = new Date("2026-12-20T22:59:00Z");

const deadline = (overrides: Partial<IncomingDeadline> = {}): IncomingDeadline => ({
  courseId: "course-kta",
  dueAt: DUE,
  objectKey: "exc:4663205",
  title: "Blatt 4",
  uid: "77_Uni_Stuttgart",
  ...overrides
});

const stored = (overrides: Partial<StoredDeadline> = {}): StoredDeadline => ({
  endAt: DUE,
  externalKey: "ilias:77_Uni_Stuttgart",
  id: "todo-1",
  sourceEditedAt: null,
  sourceMissingAt: null,
  status: "OPEN",
  title: "Blatt 4",
  uniCourseId: "course-kta",
  uniObjectKey: "exc:4663205",
  ...overrides
});

const plan = (incoming: IncomingDeadline[], todos: StoredDeadline[], extra: { ignored?: string[] } = {}) =>
  planDeadlines({ cutoff: CUTOFF, ignoredObjects: new Set(extra.ignored), incoming, now: NOW, reminder: "EVENING_BEFORE", stored: todos, userId: "user-1" });

describe("planDeadlines", () => {
  it("creates a todo in the Uni lane with the ILIAS link and the evening reminder", () => {
    const result = plan([deadline()], []);

    expect(result.create).toEqual([
      expect.objectContaining({
        area: "UNI",
        description: "https://ilias3.uni-stuttgart.de/go/exc/4663205",
        endAt: DUE,
        externalKey: "ilias:77_Uni_Stuttgart",
        priorityLane: "UNI_WORK",
        reminderAt: new Date("2026-12-19T19:00:00Z"),
        reminderEnabled: true,
        startAt: DUE,
        uniCourseId: "course-kta",
        uniObjectKey: "exc:4663205",
        userId: "user-1"
      })
    ]);
    expect(result.created).toHaveLength(1);
  });

  it("drops a reminder that already lies in the past", () => {
    const result = plan([deadline({ dueAt: new Date("2026-12-14T18:00:00Z") })], []);

    expect(result.create[0]).toMatchObject({ reminderAt: null, reminderEnabled: true });
  });

  it("does nothing for a todo that did not change, and never touches the status of a done one", () => {
    expect(plan([deadline()], [stored()]).update).toEqual([]);
    expect(plan([deadline()], [stored({ status: "DONE" })]).update).toEqual([]);
  });

  it("updates title and due time with a new reminder, but leaves the status alone", () => {
    const moved = new Date("2026-12-21T22:59:00Z");
    const [update] = plan([deadline({ dueAt: moved, title: "Blatt 4 (neu)" })], [stored({ status: "DONE" })]).update;

    expect(update.id).toBe("todo-1");
    expect(update.data).toEqual({ endAt: moved, reminderAt: new Date("2026-12-20T19:00:00Z"), reminderEnabled: true, startAt: moved, title: "Blatt 4 (neu)" });
    expect(update.data).not.toHaveProperty("status");
  });

  it("flags an open todo that vanished from the feed, and clears the flag when it returns", () => {
    expect(plan([], [stored()]).update).toEqual([{ data: { sourceMissingAt: NOW }, id: "todo-1" }]);
    expect(plan([deadline()], [stored({ sourceMissingAt: NOW })]).update).toEqual([{ data: { sourceMissingAt: null }, id: "todo-1" }]);
  });

  it("does not flag done todos, todos before the feed window, ignored objects or todos already flagged", () => {
    expect(plan([], [stored({ status: "DONE" })]).update).toEqual([]);
    expect(plan([], [stored({ endAt: new Date("2026-11-01T10:00:00Z") })]).update).toEqual([]);
    expect(plan([], [stored()], { ignored: ["exc:4663205"] }).update).toEqual([]);
    expect(plan([], [stored({ sourceMissingAt: NOW })]).update).toEqual([]);
  });

  it("follows the course of the ILIAS object", () => {
    const [update] = plan([deadline({ courseId: "course-ase" })], [stored()]).update;

    expect(update.data).toEqual({ uniCourseId: "course-ase" });
  });

  it("leaves a title and due time the user edited alone, but still clears the missing flag", () => {
    const edited = stored({ endAt: new Date("2026-12-22T10:00:00Z"), sourceEditedAt: NOW, sourceMissingAt: NOW, title: "Mein Titel" });

    expect(plan([deadline()], [edited]).update).toEqual([{ data: { sourceMissingAt: null }, id: "todo-1" }]);
  });
});
