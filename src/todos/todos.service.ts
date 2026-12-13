import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, TodoStatus } from "@prisma/client";
import { CategoriesService } from "../categories/categories.service";
import { AppEnv } from "../config/env.validation";
import { PrismaService } from "../prisma/prisma.service";
import { CreateTodoDto } from "./dto/create-todo.dto";
import { TodoFiltersDto } from "./dto/todo-filters.dto";
import { UpdateTodoDto } from "./dto/update-todo.dto";
import { todoInclude } from "./todo-include";
import { editsImportedDeadline } from "../uni/uni-deadline-edits";
import { resolveRecurrence } from "./todo-recurrence";

@Injectable()
export class TodosService {
  constructor(
    private readonly categoriesService: CategoriesService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  private get timeZone() {
    return this.config.get("APP_TIME_ZONE", { infer: true });
  }

  findAll(userId: string, filters: TodoFiltersDto) {
    return this.prisma.todo.findMany({
      include: todoInclude,
      orderBy: [{ startAt: "asc" }, { createdAt: "desc" }],
      where: this.buildWhere(userId, filters)
    });
  }

  async findOne(userId: string, id: string) {
    const todo = await this.prisma.todo.findFirst({
      include: todoInclude,
      where: { id, userId }
    });

    if (!todo) {
      throw new NotFoundException("Todo not found");
    }

    return todo;
  }

  async create(userId: string, dto: CreateTodoDto) {
    if (dto.categoryId) {
      await this.categoriesService.ensureCategoryExists(userId, dto.categoryId);
    }

    if (dto.uniCourseId) {
      const course = await this.prisma.uniCourse.findFirst({ select: { id: true }, where: { id: dto.uniCourseId, userId } });
      if (!course) throw new BadRequestException("Fach nicht gefunden");
    }

    const startAt = this.toDate(dto.startAt);
    this.ensureValidTimeRange(startAt, this.toDate(dto.endAt));

    // A calendar entry is taken over only once, so a double tap never creates two todos.
    if (dto.externalKey) {
      const existing = await this.prisma.todo.findFirst({
        include: todoInclude,
        where: { externalKey: dto.externalKey, userId }
      });
      if (existing) return existing;
    }

    const recurrence = resolveRecurrence(
      {
        interval: dto.recurrenceInterval ?? null,
        type: dto.recurrenceType ?? null,
        until: this.toDate(dto.recurrenceUntil),
        weekdays: dto.recurrenceWeekdays ?? []
      },
      startAt,
      null,
      this.timeZone
    );

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.todo.create({
        data: {
          ...recurrence,
          area: dto.area,
          calendarEnabled: dto.calendarEnabled,
          categoryId: dto.categoryId,
          description: dto.description,
          endAt: this.toDate(dto.endAt),
          externalKey: dto.externalKey,
          priorityLane: dto.priorityLane,
          reminderAt: this.toDate(dto.reminderAt),
          reminderEnabled: dto.reminderEnabled,
          startAt,
          subtasks: { create: (dto.subtasks ?? []).map((title, position) => ({ position, title: title.trim() })) },
          title: dto.title,
          uniCourseId: dto.uniCourseId,
          userId
        },
        include: todoInclude
      });

      if (!recurrence.recurrenceType) return created;

      // The first todo names its series, later occurrences copy the id.
      return tx.todo.update({ data: { seriesId: created.id }, include: todoInclude, where: { id: created.id } });
    });
  }

  async update(userId: string, id: string, dto: UpdateTodoDto) {
    const todo = await this.ensureTodoExists(userId, id);

    if (dto.categoryId) {
      await this.categoriesService.ensureCategoryExists(userId, dto.categoryId);
    }

    const startAt = dto.startAt !== undefined ? this.toDate(dto.startAt) : todo.startAt;
    const endAt = dto.endAt !== undefined ? this.toDate(dto.endAt) : todo.endAt;
    this.ensureValidTimeRange(startAt, endAt);

    const data = this.toUpdateData(dto);
    if (editsImportedDeadline(todo, dto)) data.sourceEditedAt = new Date();
    this.applyRecurrence(data, dto, todo, startAt);

    return this.prisma.todo.update({ data, include: todoInclude, where: { id } });
  }

  /** Deletes one todo. With `series` the open occurrence of its series goes and done ones stay as history. */
  async remove(userId: string, id: string, series = false) {
    const todo = await this.ensureTodoExists(userId, id);

    if (series && todo.seriesId) {
      await this.prisma.todo.deleteMany({ where: { seriesId: todo.seriesId, status: TodoStatus.OPEN, userId } });
    } else {
      await this.prisma.todo.delete({ where: { id } });
    }

    return { success: true };
  }

  private async ensureTodoExists(userId: string, id: string) {
    const todo = await this.prisma.todo.findFirst({
      where: { id, userId }
    });

    if (!todo) {
      throw new NotFoundException("Todo not found");
    }

    return todo;
  }

  /** Merges the repeat fields of the request with the stored ones. Editing the open occurrence edits the series. */
  private applyRecurrence(
    data: Prisma.TodoUpdateInput,
    dto: UpdateTodoDto,
    todo: Awaited<ReturnType<TodosService["ensureTodoExists"]>>,
    startAt: Date | null
  ) {
    const recurrence = resolveRecurrence(
      {
        interval: dto.recurrenceInterval !== undefined ? (dto.recurrenceInterval ?? null) : todo.recurrenceInterval,
        type: dto.recurrenceType !== undefined ? (dto.recurrenceType ?? null) : todo.recurrenceType,
        until: dto.recurrenceUntil !== undefined ? this.toDate(dto.recurrenceUntil) : todo.recurrenceUntil,
        weekdays: dto.recurrenceWeekdays !== undefined ? (dto.recurrenceWeekdays ?? []) : todo.recurrenceWeekdays
      },
      startAt,
      dto.startAt !== undefined || dto.recurrenceType !== undefined ? null : todo.recurrenceAnchorDay,
      this.timeZone
    );

    Object.assign(data, recurrence);

    if (recurrence.recurrenceType && !todo.seriesId) data.seriesId = todo.id;
  }

  private buildWhere(userId: string, filters: TodoFiltersDto): Prisma.TodoWhereInput {
    const where: Prisma.TodoWhereInput = {
      userId
    };

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.area) {
      where.area = filters.area;
    }

    if (filters.priorityLane) {
      where.priorityLane = filters.priorityLane;
    }

    if (filters.categoryId) {
      where.categoryId = filters.categoryId;
    }

    if (filters.from || filters.to) {
      const range = {
        gte: this.toFilterDate(filters.from),
        lte: this.toFilterDate(filters.to)
      };
      where.startAt = range;
    }

    return where;
  }

  /** A field that is `undefined` was not sent and stays as it is, `null` clears it. (Class fields exist as own properties, so `in` cannot tell.) */
  private toUpdateData(dto: UpdateTodoDto): Prisma.TodoUpdateInput {
    const data: Prisma.TodoUpdateInput = {};

    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.status !== undefined) {
      data.status = dto.status;
      data.completedAt = dto.status === TodoStatus.DONE ? new Date() : null;
    }
    if (dto.priorityLane !== undefined) data.priorityLane = dto.priorityLane;
    if (dto.area !== undefined) data.area = dto.area;
    if (dto.startAt !== undefined) data.startAt = this.toDate(dto.startAt);
    if (dto.endAt !== undefined) data.endAt = this.toDate(dto.endAt);
    if (dto.reminderAt !== undefined) data.reminderAt = this.toDate(dto.reminderAt);
    if (dto.reminderEnabled !== undefined) data.reminderEnabled = dto.reminderEnabled;
    if (dto.calendarEnabled !== undefined) data.calendarEnabled = dto.calendarEnabled;
    if (dto.categoryId !== undefined) data.category = dto.categoryId ? { connect: { id: dto.categoryId } } : { disconnect: true };

    return data;
  }

  private toDate(value?: string | null) {
    return value ? new Date(value) : null;
  }

  private toFilterDate(value?: string) {
    return value ? new Date(value) : undefined;
  }

  private ensureValidTimeRange(startAt: Date | null, endAt: Date | null) {
    if (startAt && endAt && endAt.getTime() < startAt.getTime()) {
      throw new BadRequestException("Todo end time must be after start time");
    }
  }
}
