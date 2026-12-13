import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService } from "../households/access.service";
import { resolveHouseholdId } from "../households/sharing";
import { HOUSEHOLD_ROTATION_SIZE } from "../households/household.constants";
import { PrismaService } from "../prisma/prisma.service";
import { SharedEventsService } from "../push/shared-events.service";
import { CreateHouseholdTaskDto } from "./dto/create-household-task.dto";
import { UpdateHouseholdTaskDto } from "./dto/update-household-task.dto";
import { taskInclude, toTaskResponse } from "./household-task.mapper";
import { validateInterval } from "../common/recurrence";

/** Routines (household tasks), private to one user or shared with the household. */
@Injectable()
export class HouseholdService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly events: SharedEventsService
  ) {}

  async findAll(userId: string) {
    const householdId = await this.access.householdIdOf(userId);
    const tasks = await this.prisma.householdTask.findMany({
      include: taskInclude,
      orderBy: [{ nextDueAt: "asc" }, { createdAt: "desc" }],
      where: this.access.taskWhere(userId, householdId)
    });

    return tasks.map(toTaskResponse);
  }

  async findOne(userId: string, id: string) {
    return toTaskResponse(await this.findVisibleTask(userId, id));
  }

  async create(userId: string, dto: CreateHouseholdTaskDto) {
    validateInterval(dto.recurrenceType, dto.interval);

    const memberOf = await this.access.householdIdOf(userId);
    // New entries are shared while the user is in a household, unless they say otherwise.
    const householdId = resolveHouseholdId({
      actorHouseholdId: memberOf,
      actorId: userId,
      creatorId: userId,
      currentHouseholdId: null,
      shared: dto.shared ?? memberOf !== null
    });

    await this.validateSharing(householdId, dto.assigneeId, dto.rotate === true);

    const task = await this.prisma.householdTask.create({
      data: {
        assigneeId: dto.assigneeId ?? null,
        description: dto.description,
        householdId,
        icon: dto.icon,
        interval: dto.interval,
        nextDueAt: this.toDate(dto.nextDueAt),
        recurrenceType: dto.recurrenceType,
        reminderAt: this.toDate(dto.reminderAt),
        reminderEnabled: dto.reminderEnabled,
        rotate: dto.rotate ?? false,
        title: dto.title,
        userId
      },
      include: taskInclude
    });
    this.events.routineAssigned({ actorId: userId, previousAssigneeId: null, task });

    return toTaskResponse(task);
  }

  async update(userId: string, id: string, dto: UpdateHouseholdTaskDto) {
    const existing = await this.findVisibleTask(userId, id);
    const recurrenceType = dto.recurrenceType ?? existing.recurrenceType;
    const interval = dto.interval === undefined ? existing.interval : dto.interval;

    validateInterval(recurrenceType, interval);

    const householdId = resolveHouseholdId({
      actorHouseholdId: await this.access.householdIdOf(userId),
      actorId: userId,
      creatorId: existing.userId,
      currentHouseholdId: existing.householdId,
      shared: dto.shared
    });
    const madePrivate = existing.householdId !== null && householdId === null;

    await this.validateSharing(householdId, dto.assigneeId, dto.rotate === true);

    const task = await this.prisma.householdTask.update({
      data: {
        ...this.toUpdateData(dto),
        // A private routine has no assignee and nothing to rotate.
        assigneeId: madePrivate ? null : dto.assigneeId === undefined ? existing.assigneeId : dto.assigneeId,
        householdId,
        rotate: madePrivate ? false : (dto.rotate ?? existing.rotate)
      },
      include: taskInclude,
      where: { id }
    });
    this.events.routineAssigned({ actorId: userId, previousAssigneeId: existing.assigneeId, task });

    return toTaskResponse(task);
  }

  async remove(userId: string, id: string) {
    await this.findVisibleTask(userId, id);
    await this.prisma.householdTask.delete({ where: { id } });

    return { success: true };
  }

  /** The routine when the user may see it (own private one or shared with their household), else 404. */
  async findVisibleTask(userId: string, id: string) {
    const householdId = await this.access.householdIdOf(userId);
    const task = await this.prisma.householdTask.findFirst({
      include: taskInclude,
      where: { id, ...this.access.taskWhere(userId, householdId) }
    });

    if (!task) {
      throw new NotFoundException("Household task not found");
    }

    return task;
  }

  /** Assignee and rotation only make sense on shared routines, rotation needs exactly two people. */
  private async validateSharing(householdId: string | null, assigneeId: string | null | undefined, rotate: boolean) {
    if (assigneeId) {
      if (!householdId) throw new BadRequestException("Zuständigkeit gibt es nur bei geteilten Routinen");
      await this.access.assertMember(householdId, assigneeId);
    }

    if (rotate) {
      if (!householdId || (await this.access.memberCount(householdId)) !== HOUSEHOLD_ROTATION_SIZE) {
        throw new BadRequestException("Abwechselnd geht nur geteilt mit einer zweiten Person");
      }
    }
  }

  private toUpdateData(dto: UpdateHouseholdTaskDto): Prisma.HouseholdTaskUncheckedUpdateInput {
    const data: Prisma.HouseholdTaskUncheckedUpdateInput = {};

    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.icon !== undefined) data.icon = dto.icon;
    if (dto.recurrenceType !== undefined) data.recurrenceType = dto.recurrenceType;
    if (dto.interval !== undefined) data.interval = dto.interval;
    if (dto.nextDueAt !== undefined) data.nextDueAt = this.toDate(dto.nextDueAt);
    if (dto.reminderEnabled !== undefined) data.reminderEnabled = dto.reminderEnabled;
    if (dto.reminderAt !== undefined) data.reminderAt = this.toDate(dto.reminderAt);

    return data;
  }

  private toDate(value?: string | null) {
    return value ? new Date(value) : null;
  }
}
