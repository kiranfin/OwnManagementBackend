import { Prisma } from "@prisma/client";
import { personSelect, toPersonRef } from "../common/person";

/** Relations every routine response carries, defined once so all endpoints return the same shape. */
export const taskInclude = {
  assignee: { select: personSelect },
  lastCompletedBy: { select: personSelect }
} satisfies Prisma.HouseholdTaskInclude;

type TaskRow = Prisma.HouseholdTaskGetPayload<{ include: typeof taskInclude }>;

export function toTaskResponse(task: TaskRow) {
  const { assignee, lastCompletedBy, ...rest } = task;

  return {
    ...rest,
    assignee: toPersonRef(assignee),
    lastCompletedBy: toPersonRef(lastCompletedBy),
    shared: task.householdId !== null
  };
}
