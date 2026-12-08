/**
 * Who is next when a rotating routine is completed: the member who did not do it this time.
 * Doing someone else's turn therefore passes the routine back to them. Rotation only works with
 * exactly two people, otherwise the current assignee stays.
 */
export function nextAssignee(
  memberIds: readonly string[],
  currentAssigneeId: string | null,
  completedById: string
): string | null {
  if (memberIds.length !== 2 || !memberIds.includes(completedById)) return currentAssigneeId;

  return memberIds.find((id) => id !== completedById) ?? currentAssigneeId;
}
