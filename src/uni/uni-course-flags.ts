import { UniEventKind } from "@prisma/client";

export type CourseFlag = "NO_DEADLINES_FROM_ILIAS" | "NO_EXAM" | "RELATIVE_DEADLINE";

type FlagInput = {
  hasExam: boolean;
  /** An ILIAS exercise is assigned to the course, or a deadline of the feed became a todo. */
  hasIliasDeadlines: boolean;
  hasRelativeDeadline: boolean;
  kinds: ReadonlySet<UniEventKind>;
  noDeadlines: boolean;
};

/**
 * Hints the app shows on a course. A course with exercises or seminar dates but no deadlines from ILIAS is the case
 * the user should look at (or answer "has no submissions").
 */
export function courseFlags(input: FlagInput): CourseFlag[] {
  const flags: CourseFlag[] = [];
  const submitsWork = input.kinds.has("EXERCISE") || input.kinds.has("SEMINAR");

  if (submitsWork && !input.hasIliasDeadlines && !input.hasRelativeDeadline && !input.noDeadlines) flags.push("NO_DEADLINES_FROM_ILIAS");
  if (input.hasRelativeDeadline) flags.push("RELATIVE_DEADLINE");
  if (!input.hasExam) flags.push("NO_EXAM");

  return flags;
}
