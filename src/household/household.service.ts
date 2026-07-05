import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, RecurrenceType } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateHouseholdTaskDto } from "./dto/create-household-task.dto";
import { UpdateHouseholdTaskDto } from "./dto/update-household-task.dto";

@Injectable()
export class HouseholdService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(userId: string) {
    return this.prisma.householdTask.findMany({
      orderBy: [{ nextDueAt: "asc" }, { createdAt: "desc" }],
      where: { userId }
    });
  }

  async findOne(userId: string, id: string) {
    return this.ensureTaskExists(userId, id);
  }

  create(userId: string, dto: CreateHouseholdTaskDto) {
    this.validateInterval(dto.recurrenceType, dto.interval);

    return this.prisma.householdTask.create({
      data: {
        description: dto.description,
        icon: dto.icon,
        interval: dto.interval,
        nextDueAt: this.toDate(dto.nextDueAt),
        recurrenceType: dto.recurrenceType,
        reminderAt: this.toDate(dto.reminderAt),
        reminderEnabled: dto.reminderEnabled,
        title: dto.title,
        userId
      }
    });
  }

  async update(userId: string, id: string, dto: UpdateHouseholdTaskDto) {
    const existingTask = await this.ensureTaskExists(userId, id);
    const recurrenceType = dto.recurrenceType ?? existingTask.recurrenceType;
    const interval = dto.interval === undefined ? existingTask.interval : dto.interval;

    this.validateInterval(recurrenceType, interval);

    return this.prisma.householdTask.update({
      data: this.toUpdateData(dto),
      where: { id }
    });
  }

  async remove(userId: string, id: string) {
    await this.ensureTaskExists(userId, id);

    await this.prisma.householdTask.delete({
      where: { id }
    });

    return { success: true };
  }

  async complete(userId: string, id: string) {
    const task = await this.ensureTaskExists(userId, id);
    const completedAt = new Date();
    let nextDueAt = this.calculateNextDueAt(task.nextDueAt ?? completedAt, task.recurrenceType, task.interval);

    while (nextDueAt <= completedAt) {
      nextDueAt = this.calculateNextDueAt(nextDueAt, task.recurrenceType, task.interval);
    }

    return this.prisma.householdTask.update({
      data: {
        lastCompletedAt: completedAt,
        nextDueAt
      },
      where: { id }
    });
  }

  private async ensureTaskExists(userId: string, id: string) {
    const task = await this.prisma.householdTask.findFirst({
      where: { id, userId }
    });

    if (!task) {
      throw new NotFoundException("Household task not found");
    }

    return task;
  }

  private calculateNextDueAt(from: Date, recurrenceType: RecurrenceType, interval?: number | null) {
    const nextDueAt = new Date(from);

    if (recurrenceType === RecurrenceType.DAILY) {
      nextDueAt.setDate(nextDueAt.getDate() + 1);
      return nextDueAt;
    }

    if (recurrenceType === RecurrenceType.WEEKLY) {
      nextDueAt.setDate(nextDueAt.getDate() + 7);
      return nextDueAt;
    }

    if (recurrenceType === RecurrenceType.MONTHLY) {
      nextDueAt.setMonth(nextDueAt.getMonth() + 1);
      return nextDueAt;
    }

    if (!interval || interval <= 0) {
      throw new BadRequestException("interval is required for CUSTOM_INTERVAL recurrence");
    }

    nextDueAt.setDate(nextDueAt.getDate() + interval);
    return nextDueAt;
  }

  private validateInterval(recurrenceType: RecurrenceType, interval?: number | null) {
    if (recurrenceType === RecurrenceType.CUSTOM_INTERVAL && (!interval || interval <= 0)) {
      throw new BadRequestException("interval is required for CUSTOM_INTERVAL recurrence");
    }
  }

  private toUpdateData(dto: UpdateHouseholdTaskDto): Prisma.HouseholdTaskUpdateInput {
    const data: Prisma.HouseholdTaskUpdateInput = {};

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
