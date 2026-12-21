import { DEADLINE_KEY_PREFIX } from "./uni-deadlines.sync";
import { EXAM_KEY_PREFIX } from "./uni-exam-todos";

type DeadlineTodo = { endAt: Date | null; externalKey: string | null; startAt: Date | null; title: string };
type DeadlineChanges = { endAt?: string | null; startAt?: string | null; title?: string };

const sameTime = (stored: Date | null, value: string | null) => (stored?.getTime() ?? null) === (value ? new Date(value).getTime() : null);

/**
 * Whether an update changes the title or the due time of a todo that the sync writes (an ILIAS deadline or an exam).
 * Only then the sync has to leave those two alone: saving the notes of a todo must not stop it from following the feed.
 */
export function editsImportedDeadline(todo: DeadlineTodo, changes: DeadlineChanges): boolean {
  if (!todo.externalKey?.startsWith(DEADLINE_KEY_PREFIX) && !todo.externalKey?.startsWith(EXAM_KEY_PREFIX)) return false;

  return (
    (changes.title !== undefined && changes.title !== todo.title) ||
    (changes.startAt !== undefined && !sameTime(todo.startAt, changes.startAt)) ||
    (changes.endAt !== undefined && !sameTime(todo.endAt, changes.endAt))
  );
}
