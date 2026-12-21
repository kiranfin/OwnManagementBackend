import { Prisma } from "@prisma/client";
import { ExamDate, planExamTodos, StoredExamTodo, syncExamTodos } from "./uni-exam-todos";

const NOW = new Date("2027-02-01T10:00:00Z");
const START = new Date("2027-02-20T08:00:00Z");
const END = new Date("2027-02-20T10:00:00Z");

const exam = (overrides: Partial<ExamDate> = {}): ExamDate => ({ courseId: "course-1", endAt: END, location: "V57.04", startAt: START, title: "Analysis", uid: "campus-1", ...overrides });

const stored = (overrides: Partial<StoredExamTodo> = {}): StoredExamTodo => ({
  description: "Ort: V57.04",
  endAt: END,
  externalKey: "exam:campus-1",
  id: "todo-1",
  sourceEditedAt: null,
  startAt: START,
  status: "OPEN",
  title: "Prüfung: Analysis",
  uniCourseId: "course-1",
  ...overrides
});

const plan = (exams: ExamDate[], todos: StoredExamTodo[] = []) => planExamTodos({ exams, now: NOW, reminder: "EVENING_BEFORE", stored: todos, userId: "user-1" });

describe("planExamTodos", () => {
  it("creates a todo in the Uni lane for a new exam, with the room and the reminder of the settings", () => {
    const [created] = plan([exam()]).create;

    expect(created).toMatchObject({
      area: "UNI",
      description: "Ort: V57.04",
      endAt: END,
      externalKey: "exam:campus-1",
      priorityLane: "UNI_WORK",
      reminderEnabled: true,
      startAt: START,
      title: "Prüfung: Analysis",
      uniCourseId: "course-1",
      userId: "user-1"
    });
    expect(created.reminderAt).toEqual(new Date("2027-02-19T19:00:00Z"));
  });

  it("creates no todo for an exam that is over, and none without a room note", () => {
    expect(plan([exam({ endAt: new Date("2027-01-31T10:00:00Z"), startAt: new Date("2027-01-31T08:00:00Z") })]).create).toEqual([]);
    expect(plan([exam({ location: null })]).create[0].description).toBeNull();
  });

  it("changes nothing for a todo that matches its exam", () => {
    expect(plan([exam()], [stored()])).toEqual({ create: [], remove: [], update: [] });
  });

  it("moves the todo and its reminder when the exam moves, never its status", () => {
    const moved = new Date("2027-02-22T08:00:00Z");
    const [change] = plan([exam({ endAt: new Date("2027-02-22T10:00:00Z"), startAt: moved })], [stored({ status: "DONE" })]).update;

    expect(change.data).toMatchObject({ endAt: new Date("2027-02-22T10:00:00Z"), reminderAt: new Date("2027-02-21T19:00:00Z"), startAt: moved });
    expect(change.data).not.toHaveProperty("status");
  });

  it("keeps a title and time the user edited, but still follows the course", () => {
    const [change] = plan([exam({ courseId: "course-2", startAt: new Date("2027-02-22T08:00:00Z"), title: "Analysis 2" })], [stored({ sourceEditedAt: NOW })]).update;

    expect(change.data).toEqual({ uniCourseId: "course-2" });
  });

  it("follows a new room, but leaves notes the user wrote", () => {
    expect(plan([exam({ location: "V38.01" })], [stored()]).update[0].data).toEqual({ description: "Ort: V38.01" });
    expect(plan([exam({ location: "V38.01" })], [stored({ description: "Taschenrechner mitnehmen" })]).update).toEqual([]);
  });

  it("deletes the open todo of an exam that is gone, but keeps a finished one", () => {
    expect(plan([], [stored()]).remove).toEqual(["todo-1"]);
    expect(plan([], [stored({ status: "DONE" })]).remove).toEqual([]);
  });

  it("does not create a second todo for an exam that already has one", () => {
    expect(plan([exam()], [stored({ status: "ARCHIVED" })]).create).toEqual([]);
  });
});

describe("syncExamTodos", () => {
  function setup(events: ExamDate[], todos: StoredExamTodo[], reminder?: "OFF") {
    const db = {
      todo: { createMany: jest.fn(), deleteMany: jest.fn(), findMany: jest.fn(() => Promise.resolve(todos)), update: jest.fn() },
      uniEvent: { findMany: jest.fn(() => Promise.resolve(events)) },
      uniSettings: { findUnique: jest.fn(() => Promise.resolve(reminder ? { reminder } : null)) }
    };

    return { db, run: () => syncExamTodos(db as unknown as Prisma.TransactionClient, "user-1", NOW) };
  }

  it("reads only the visible exams and the exam todos of the user, and writes the plan", async () => {
    const { db, run } = setup([exam()], [stored({ externalKey: "exam:gone", id: "old" })]);
    await run();

    expect(db.uniEvent.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { dismissed: false, kind: "EXAM", userId: "user-1" } }));
    expect(db.todo.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { externalKey: { startsWith: "exam:" }, userId: "user-1" } }));
    expect(db.todo.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ externalKey: "exam:campus-1" })], skipDuplicates: true });
    expect(db.todo.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["old"] }, userId: "user-1" } });
  });

  it("writes nothing when everything matches, and uses the reminder of the settings", async () => {
    const same = setup([exam()], [stored()]);
    await same.run();
    expect(same.db.todo.createMany).not.toHaveBeenCalled();
    expect(same.db.todo.deleteMany).not.toHaveBeenCalled();
    expect(same.db.todo.update).not.toHaveBeenCalled();

    const off = setup([exam()], [], "OFF");
    await off.run();
    expect(off.db.todo.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ reminderAt: null, reminderEnabled: false })], skipDuplicates: true });
  });
});
