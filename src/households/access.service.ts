import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

/** Private entries of the user plus, when in a household, everything shared with it. */
export function visibleTasksWhere(userId: string, householdId: string | null): Prisma.HouseholdTaskWhereInput {
  return { OR: [{ householdId: null, userId }, ...(householdId ? [{ householdId }] : [])] };
}

export function visibleListsWhere(userId: string, householdId: string | null): Prisma.ShoppingListWhereInput {
  return { OR: [{ householdId: null, userId }, ...(householdId ? [{ householdId }] : [])] };
}

/**
 * Decides which routines and markets a user may see. Every query on shared data goes through
 * here, so private entries of the other person never leak.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async householdIdOf(userId: string): Promise<string | null> {
    const member = await this.prisma.householdMember.findUnique({
      select: { householdId: true },
      where: { userId }
    });

    return member?.householdId ?? null;
  }

  taskWhere(userId: string, householdId: string | null) {
    return visibleTasksWhere(userId, householdId);
  }

  listWhere(userId: string, householdId: string | null) {
    return visibleListsWhere(userId, householdId);
  }

  /** Throws when the person is not a member of the household, used for assignees. */
  async assertMember(householdId: string, targetUserId: string): Promise<void> {
    const member = await this.prisma.householdMember.findFirst({
      select: { id: true },
      where: { householdId, userId: targetUserId }
    });

    if (!member) {
      throw new BadRequestException("Diese Person gehört nicht zu deinem Haushalt");
    }
  }

  async memberCount(householdId: string): Promise<number> {
    return this.prisma.householdMember.count({ where: { householdId } });
  }
}
