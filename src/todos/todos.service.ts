import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Area, Prisma, TodoStatus } from "@prisma/client";
import { CategoriesService } from "../categories/categories.service";
import { PrismaService } from "../prisma/prisma.service";
import { CreateTodoDto } from "./dto/create-todo.dto";
import { TodoFiltersDto } from "./dto/todo-filters.dto";
import { UpdateTodoDto } from "./dto/update-todo.dto";

@Injectable()
export class TodosService {
  constructor(
    private readonly categoriesService: CategoriesService,
    private readonly prisma: PrismaService
  ) {}

  findAll(userId: string, filters: TodoFiltersDto) {
    return this.prisma.todo.findMany({
      include: { category: true },
      orderBy: [{ startAt: "asc" }, { createdAt: "desc" }],
      where: this.buildWhere(userId, filters)
    });
  }

  async findOne(userId: string, id: string) {
    const todo = await this.prisma.todo.findFirst({
      include: { category: true },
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

    this.ensureValidTimeRange(this.toDate(dto.startAt), this.toDate(dto.endAt));

    // A calendar entry is taken over only once, so a double tap never creates two todos.
    if (dto.externalKey) {
      const existing = await this.prisma.todo.findFirst({
        include: { category: true },
        where: { externalKey: dto.externalKey, userId }
      });
      if (existing) return existing;
    }

    return this.prisma.todo.create({
      data: {
        area: dto.area,
        calendarEnabled: dto.calendarEnabled,
        categoryId: dto.categoryId,
        description: dto.description,
        endAt: this.toDate(dto.endAt),
        externalKey: dto.externalKey,
        priorityLane: dto.priorityLane,
        reminderAt: this.toDate(dto.reminderAt),
        reminderEnabled: dto.reminderEnabled,
        startAt: this.toDate(dto.startAt),
        title: dto.title,
        userId
      },
      include: { category: true }
    });
  }

  async update(userId: string, id: string, dto: UpdateTodoDto) {
    const todo = await this.ensureTodoExists(userId, id);

    if (dto.categoryId) {
      await this.categoriesService.ensureCategoryExists(userId, dto.categoryId);
    }

    const startAt = "startAt" in dto ? this.toDate(dto.startAt) : todo.startAt;
    const endAt = "endAt" in dto ? this.toDate(dto.endAt) : todo.endAt;
    this.ensureValidTimeRange(startAt, endAt);

    return this.prisma.todo.update({
      data: this.toUpdateData(dto),
      include: { category: true },
      where: { id }
    });
  }

  async remove(userId: string, id: string) {
    await this.ensureTodoExists(userId, id);

    await this.prisma.todo.delete({
      where: { id }
    });

    return { success: true };
  }

  async complete(userId: string, id: string) {
    await this.ensureTodoExists(userId, id);

    return this.prisma.todo.update({
      data: {
        completedAt: new Date(),
        status: TodoStatus.DONE
      },
      include: { category: true },
      where: { id }
    });
  }

  async reopen(userId: string, id: string) {
    await this.ensureTodoExists(userId, id);

    return this.prisma.todo.update({
      data: {
        completedAt: null,
        status: TodoStatus.OPEN
      },
      include: { category: true },
      where: { id }
    });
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

  private toUpdateData(dto: UpdateTodoDto): Prisma.TodoUpdateInput {
    const data: Prisma.TodoUpdateInput = {};

    if ("title" in dto) data.title = dto.title;
    if ("description" in dto) data.description = dto.description;
    if ("status" in dto) {
      data.status = dto.status;
      data.completedAt = dto.status === TodoStatus.DONE ? new Date() : null;
    }
    if ("priorityLane" in dto) data.priorityLane = dto.priorityLane;
    if ("area" in dto) data.area = dto.area;
    if ("startAt" in dto) data.startAt = this.toDate(dto.startAt);
    if ("endAt" in dto) data.endAt = this.toDate(dto.endAt);
    if ("reminderAt" in dto) data.reminderAt = this.toDate(dto.reminderAt);
    if ("reminderEnabled" in dto) data.reminderEnabled = dto.reminderEnabled;
    if ("calendarEnabled" in dto) data.calendarEnabled = dto.calendarEnabled;
    if ("categoryId" in dto) data.category = dto.categoryId ? { connect: { id: dto.categoryId } } : { disconnect: true };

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
