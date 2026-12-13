import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { AppEnv } from "../config/env.validation";
import { personSelect, toPersonRef } from "../common/person";
import { nextOccurrenceAfter } from "../common/recurrence";
import { PrismaService } from "../prisma/prisma.service";
import { SharedEventsService } from "../push/shared-events.service";
import { COMPLETIONS_DEFAULT_LIMIT, ListCompletionsQueryDto } from "./dto/list-completions-query.dto";
import { HouseholdService } from "./household.service";
import { taskInclude, toTaskResponse } from "./household-task.mapper";
import { nextAssignee } from "./rotation";

/** Completing routines, who did it, rotation and the history of completions. */
@Injectable()
export class HouseholdCompletionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly householdService: HouseholdService,
    private readonly events: SharedEventsService,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  async complete(userId: string, id: string) {
    const task = await this.householdService.findVisibleTask(userId, id);
    const completedAt = new Date();
    const data: Prisma.HouseholdTaskUncheckedUpdateInput = {
      lastCompletedAt: completedAt,
      lastCompletedById: userId,
      nextDueAt: nextOccurrenceAfter(
        task.nextDueAt,
        { interval: task.interval, type: task.recurrenceType },
        completedAt,
        this.config.get("APP_TIME_ZONE", { infer: true })
      )
    };

    if (task.rotate && task.householdId) {
      const members = await this.prisma.householdMember.findMany({
        select: { userId: true },
        where: { householdId: task.householdId }
      });

      data.assigneeId = nextAssignee(
        members.map((member) => member.userId),
        task.assigneeId,
        userId
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.householdTaskCompletion.create({ data: { completedAt, taskId: id, userId } });

      return tx.householdTask.update({ data, include: taskInclude, where: { id } });
    });

    this.events.routineCompleted({ actorId: userId, task: updated });

    return toTaskResponse(updated);
  }

  /** History of a routine, newest first. Page with `cursor` set to the id of the last entry. */
  async listCompletions(userId: string, id: string, query: ListCompletionsQueryDto) {
    await this.householdService.findVisibleTask(userId, id);

    const completions = await this.prisma.householdTaskCompletion.findMany({
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: { user: { select: personSelect } },
      orderBy: [{ completedAt: "desc" }, { id: "desc" }],
      take: query.limit ?? COMPLETIONS_DEFAULT_LIMIT,
      where: { taskId: id }
    });

    return completions.map((completion) => ({
      completedAt: completion.completedAt,
      id: completion.id,
      user: toPersonRef(completion.user)
    }));
  }
}
