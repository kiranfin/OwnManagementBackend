import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, TodoStatus } from "@prisma/client";
import { AppEnv } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { todoInclude, TodoWithRelations } from "./todo-include";
import { nextOccurrenceDates, toRepeatingTodo } from "./todo-recurrence";

/** Completing, reopening and skipping todos, including the follow-up occurrence of repeating ones. */
@Injectable()
export class TodoSeriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  /** Marks the todo done. A repeating todo gets its next occurrence in the same transaction, returned as `next`. */
  async complete(userId: string, id: string) {
    const todo = await this.findTodo(userId, id);

    if (todo.status === TodoStatus.DONE && todo.recurrenceType) {
      const followUp = await this.findFollowUp(this.prisma, id);

      return { ...todo, next: followUp?.status === TodoStatus.OPEN ? followUp : null };
    }

    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const completed = await tx.todo.update({
        data: { completedAt: now, status: TodoStatus.DONE },
        include: todoInclude,
        where: { id }
      });

      return { ...completed, next: await this.createFollowUp(tx, todo, now, id) };
    });
  }

  /** Undo of a completion: a follow-up that is still open is taken away again. */
  async reopen(userId: string, id: string) {
    await this.findTodo(userId, id);

    return this.prisma.$transaction(async (tx) => {
      await tx.todo.deleteMany({ where: { previousTodoId: id, status: TodoStatus.OPEN, userId } });

      return tx.todo.update({ data: { completedAt: null, status: TodoStatus.OPEN }, include: todoInclude, where: { id } });
    });
  }

  /** Skips one occurrence: the open todo is deleted and the next one created. Done occurrences stay as history. */
  async skip(userId: string, id: string) {
    const todo = await this.findTodo(userId, id);

    if (!toRepeatingTodo(todo)) throw new BadRequestException("Only repeating todos can be skipped");
    if (todo.status !== TodoStatus.OPEN) throw new BadRequestException("Only an open occurrence can be skipped");

    return this.prisma.$transaction(async (tx) => {
      const next = await this.createFollowUp(tx, todo, new Date(), null);
      await tx.todo.delete({ where: { id } });

      return { next, success: true };
    });
  }

  private async createFollowUp(tx: Prisma.TransactionClient, todo: TodoWithRelations, now: Date, previousTodoId: string | null) {
    const repeating = toRepeatingTodo(todo);

    if (!repeating) return null;

    if (previousTodoId) {
      // A reopened and completed-again todo already has its follow-up (previousTodoId is unique).
      const existing = await this.findFollowUp(tx, previousTodoId);

      if (existing) return existing.status === TodoStatus.OPEN ? existing : null;
    }

    const dates = nextOccurrenceDates(repeating, now, this.config.get("APP_TIME_ZONE", { infer: true }));

    if (!dates) return null;

    return tx.todo.create({
      data: {
        ...dates,
        area: todo.area,
        calendarEnabled: todo.calendarEnabled,
        categoryId: todo.categoryId,
        description: todo.description,
        previousTodoId,
        priorityLane: todo.priorityLane,
        recurrenceAnchorDay: todo.recurrenceAnchorDay,
        recurrenceInterval: todo.recurrenceInterval,
        recurrenceType: todo.recurrenceType,
        recurrenceUntil: todo.recurrenceUntil,
        recurrenceWeekdays: todo.recurrenceWeekdays,
        reminderEnabled: todo.reminderEnabled,
        seriesId: todo.seriesId ?? todo.id,
        // The checklist is a template: every occurrence starts with all items unchecked.
        subtasks: { create: todo.subtasks.map((subtask, position) => ({ position, title: subtask.title })) },
        title: todo.title,
        userId: todo.userId
      },
      include: todoInclude
    });
  }

  private findFollowUp(client: Prisma.TransactionClient | PrismaService, previousTodoId: string) {
    return client.todo.findFirst({ include: todoInclude, where: { previousTodoId } });
  }

  private async findTodo(userId: string, id: string) {
    const todo = await this.prisma.todo.findFirst({ include: todoInclude, where: { id, userId } });

    if (!todo) throw new NotFoundException("Todo not found");

    return todo;
  }
}
