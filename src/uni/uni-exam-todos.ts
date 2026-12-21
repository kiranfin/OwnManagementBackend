import { Prisma, TodoStatus, UniReminder } from "@prisma/client";
import { reminderData } from "./uni-deadlines.sync";

/** Todos made from an exam carry `exam:<uid of the date>` as their `externalKey`. */
export const EXAM_KEY_PREFIX = "exam:";

const TITLE_PREFIX = "Prüfung: ";
const LOCATION_PREFIX = "Ort: ";
/** Same as the column default of `UniSettings.reminder`, for a user who never opened the settings. */
const DEFAULT_REMINDER: UniReminder = "EVENING_BEFORE";

export type ExamDate = { courseId: string | null; endAt: Date; location: string | null; startAt: Date; title: string; uid: string };

export type StoredExamTodo = {
  description: string | null;
  endAt: Date | null;
  externalKey: string | null;
  id: string;
  sourceEditedAt: Date | null;
  startAt: Date | null;
  status: TodoStatus;
  title: string;
  uniCourseId: string | null;
};

export type ExamTodoPlan = {
  create: Prisma.TodoCreateManyInput[];
  remove: string[];
  update: Array<{ data: Prisma.TodoUncheckedUpdateInput; id: string }>;
};

type PlanInput = { exams: ExamDate[]; now: Date; reminder: UniReminder; stored: StoredExamTodo[]; userId: string };

const keyOf = (exam: ExamDate) => `${EXAM_KEY_PREFIX}${exam.uid}`;
const locationNote = (location: string | null) => (location ? `${LOCATION_PREFIX}${location}` : null);
const sameTime = (stored: Date | null, next: Date) => stored?.getTime() === next.getTime();

function updateFor(stored: StoredExamTodo, exam: ExamDate, input: PlanInput): Prisma.TodoUncheckedUpdateInput {
  const data: Prisma.TodoUncheckedUpdateInput = {};
  const title = `${TITLE_PREFIX}${exam.title}`;
  const note = locationNote(exam.location);

  // A title or time the user changed by hand stays, only the course still follows the exam.
  if (!stored.sourceEditedAt) {
    if (stored.title !== title) data.title = title;
    if (!sameTime(stored.startAt, exam.startAt) || !sameTime(stored.endAt, exam.endAt)) {
      Object.assign(data, { endAt: exam.endAt, startAt: exam.startAt }, reminderData(input.reminder, exam.startAt, input.now));
    }
  }

  // The room follows the exam while the notes are still the one we wrote (or empty).
  const ownNote = stored.description === null || stored.description.startsWith(LOCATION_PREFIX);
  if (ownNote && stored.description !== note) data.description = note;
  if (stored.uniCourseId !== exam.courseId) data.uniCourseId = exam.courseId;

  return data;
}

/**
 * Decides what the exams do to the todos. A new exam that has not ended yet becomes a todo, a moved exam moves its
 * todo (never its status, never a title or time the user edited), and an open todo whose exam is gone (deleted, hidden
 * or its course removed) is deleted. Finished ones stay as history.
 */
export function planExamTodos(input: PlanInput): ExamTodoPlan {
  const plan: ExamTodoPlan = { create: [], remove: [], update: [] };
  const storedByKey = new Map(input.stored.map((todo) => [todo.externalKey, todo]));
  const listed = new Set(input.exams.map(keyOf));

  for (const exam of input.exams) {
    const stored = storedByKey.get(keyOf(exam));

    if (!stored) {
      if (exam.endAt < input.now) continue;

      plan.create.push({
        area: "UNI",
        description: locationNote(exam.location),
        endAt: exam.endAt,
        externalKey: keyOf(exam),
        priorityLane: "UNI_WORK",
        startAt: exam.startAt,
        title: `${TITLE_PREFIX}${exam.title}`,
        uniCourseId: exam.courseId,
        userId: input.userId,
        ...reminderData(input.reminder, exam.startAt, input.now)
      });
      continue;
    }

    const data = updateFor(stored, exam, input);
    if (Object.keys(data).length > 0) plan.update.push({ data, id: stored.id });
  }

  for (const todo of input.stored) {
    if (todo.status === "OPEN" && todo.externalKey !== null && !listed.has(todo.externalKey)) plan.remove.push(todo.id);
  }

  return plan;
}

/**
 * Brings the exam todos of one user in line with their exam dates, so every exam shows up in the todo calendar. It is
 * a full comparison, so it can run after any change of an exam (sync, manual add, edit, hide, course removal).
 */
export async function syncExamTodos(db: Prisma.TransactionClient, userId: string, now = new Date()): Promise<void> {
  const [events, stored, settings] = await Promise.all([
    db.uniEvent.findMany({ select: { courseId: true, endAt: true, location: true, startAt: true, title: true, uid: true }, where: { dismissed: false, kind: "EXAM", userId } }),
    db.todo.findMany({
      select: { description: true, endAt: true, externalKey: true, id: true, sourceEditedAt: true, startAt: true, status: true, title: true, uniCourseId: true },
      where: { externalKey: { startsWith: EXAM_KEY_PREFIX }, userId }
    }),
    db.uniSettings.findUnique({ select: { reminder: true }, where: { userId } })
  ]);
  const plan = planExamTodos({ exams: events, now, reminder: settings?.reminder ?? DEFAULT_REMINDER, stored, userId });

  if (plan.create.length > 0) await db.todo.createMany({ data: plan.create, skipDuplicates: true });
  if (plan.remove.length > 0) await db.todo.deleteMany({ where: { id: { in: plan.remove }, userId } });

  for (const { data, id } of plan.update) await db.todo.update({ data, where: { id } });
}
