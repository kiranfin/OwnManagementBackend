import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { CreateSubtaskDto, ReorderSubtasksDto, UpdateSubtaskDto } from "./dto/subtask.dto";
import { MAX_SUBTASKS_PER_TODO } from "./todo-include";

const TOO_MANY_MESSAGE = `A todo can have at most ${MAX_SUBTASKS_PER_TODO} subtasks`;

/** Checklist items of a todo. Every query goes through the todo's owner. */
@Injectable()
export class TodoSubtasksService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, todoId: string, dto: CreateSubtaskDto) {
    await this.ensureTodoExists(userId, todoId);

    return this.prisma.$transaction(async (tx) => {
      const last = await tx.todoSubtask.aggregate({ _count: true, _max: { position: true }, where: { todoId } });

      if (last._count >= MAX_SUBTASKS_PER_TODO) throw new BadRequestException(TOO_MANY_MESSAGE);

      return tx.todoSubtask.create({ data: { position: (last._max.position ?? -1) + 1, title: dto.title.trim(), todoId } });
    });
  }

  async update(userId: string, id: string, dto: UpdateSubtaskDto) {
    await this.ensureSubtaskExists(userId, id);

    return this.prisma.todoSubtask.update({
      data: { done: dto.done, title: dto.title?.trim() },
      where: { id }
    });
  }

  async remove(userId: string, id: string) {
    await this.ensureSubtaskExists(userId, id);
    await this.prisma.todoSubtask.delete({ where: { id } });

    return { success: true };
  }

  /** Stores the order of `dto.ids`, which must be exactly the ids of the todo's subtasks. */
  async reorder(userId: string, todoId: string, dto: ReorderSubtasksDto) {
    await this.ensureTodoExists(userId, todoId);
    const existing = await this.prisma.todoSubtask.findMany({ select: { id: true }, where: { todoId } });
    const known = new Set(existing.map((subtask) => subtask.id));

    if (dto.ids.length !== known.size || new Set(dto.ids).size !== known.size || dto.ids.some((id) => !known.has(id))) {
      throw new BadRequestException("ids must list every subtask of the todo exactly once");
    }

    await this.prisma.$transaction(
      dto.ids.map((id, position) => this.prisma.todoSubtask.update({ data: { position }, where: { id } }))
    );

    return this.prisma.todoSubtask.findMany({ orderBy: { position: "asc" }, where: { todoId } });
  }

  private async ensureTodoExists(userId: string, id: string) {
    const todo = await this.prisma.todo.findFirst({ select: { id: true }, where: { id, userId } });

    if (!todo) throw new NotFoundException("Todo not found");
  }

  private async ensureSubtaskExists(userId: string, id: string) {
    const subtask = await this.prisma.todoSubtask.findFirst({ select: { id: true }, where: { id, todo: { userId } } });

    if (!subtask) throw new NotFoundException("Subtask not found");
  }
}
