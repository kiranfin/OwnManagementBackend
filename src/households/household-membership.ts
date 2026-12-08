import { HouseholdRole, Prisma } from "@prisma/client";

type Member = { householdId: string; userId: string; role: HouseholdRole };

/**
 * Removes a member and cleans up after them, inside the caller's transaction.
 * Shared routines and markets stay with the household. When nobody is left they become
 * private entries of the last member, so nothing is lost with the household row.
 */
export async function detachMember(tx: Prisma.TransactionClient, member: Member): Promise<void> {
  const { householdId, userId } = member;

  const remaining = await tx.householdMember.findMany({
    orderBy: { joinedAt: "asc" },
    select: { userId: true },
    where: { householdId, userId: { not: userId } }
  });

  await tx.householdMember.delete({ where: { userId } });

  // The leaver can no longer be responsible for anything, and rotating needs two people.
  await tx.householdTask.updateMany({ data: { assigneeId: null }, where: { assigneeId: userId, householdId } });
  await tx.householdTask.updateMany({ data: { rotate: false }, where: { householdId, rotate: true } });

  if (remaining.length === 0) {
    await tx.householdTask.updateMany({
      data: { householdId: null, userId },
      where: { householdId }
    });
    await tx.shoppingList.updateMany({ data: { householdId: null, userId }, where: { householdId } });
    await tx.household.delete({ where: { id: householdId } });
    return;
  }

  if (member.role === HouseholdRole.OWNER) {
    await tx.householdMember.update({ data: { role: HouseholdRole.OWNER }, where: { userId: remaining[0].userId } });
  }
}
