import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateNoteDto } from "./dto/create-note.dto";
import { NoteFiltersDto } from "./dto/note-filters.dto";
import { UpdateNoteDto } from "./dto/update-note.dto";

@Injectable()
export class NotesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(userId: string, filters: NoteFiltersDto) {
    return this.prisma.note.findMany({
      orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
      where: this.buildWhere(userId, filters)
    });
  }

  async findOne(userId: string, id: string) {
    return this.ensureNoteExists(userId, id);
  }

  create(userId: string, dto: CreateNoteDto) {
    return this.prisma.note.create({
      data: {
        content: dto.content,
        pinned: dto.pinned,
        tags: dto.tags ?? [],
        title: dto.title,
        userId
      }
    });
  }

  async update(userId: string, id: string, dto: UpdateNoteDto) {
    await this.ensureNoteExists(userId, id);

    return this.prisma.note.update({
      data: this.toUpdateData(dto),
      where: { id }
    });
  }

  async remove(userId: string, id: string) {
    await this.ensureNoteExists(userId, id);

    await this.prisma.note.delete({
      where: { id }
    });

    return { success: true };
  }

  async setPinned(userId: string, id: string, pinned: boolean) {
    await this.ensureNoteExists(userId, id);

    return this.prisma.note.update({
      data: { pinned },
      where: { id }
    });
  }

  private async ensureNoteExists(userId: string, id: string) {
    const note = await this.prisma.note.findFirst({
      where: { id, userId }
    });

    if (!note) {
      throw new NotFoundException("Note not found");
    }

    return note;
  }

  private buildWhere(userId: string, filters: NoteFiltersDto): Prisma.NoteWhereInput {
    const where: Prisma.NoteWhereInput = { userId };

    if (filters.search) {
      where.OR = [
        { title: { contains: filters.search, mode: "insensitive" } },
        { content: { contains: filters.search, mode: "insensitive" } }
      ];
    }

    if (filters.tag) {
      where.tags = { has: filters.tag };
    }

    return where;
  }

  private toUpdateData(dto: UpdateNoteDto): Prisma.NoteUpdateInput {
    const data: Prisma.NoteUpdateInput = {};

    if (dto.title !== undefined) data.title = dto.title;
    if (dto.content !== undefined) data.content = dto.content;
    if (dto.tags !== undefined) data.tags = dto.tags;
    if (dto.pinned !== undefined) data.pinned = dto.pinned;

    return data;
  }
}
