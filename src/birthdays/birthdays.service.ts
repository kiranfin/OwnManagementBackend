import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { assertValidDate, birthdayDateError } from "./birthday-date";
import { birthdayInclude } from "./birthday-include";
import { CreateBirthdayDto } from "./dto/create-birthday.dto";
import { ImportBirthdaysDto } from "./dto/import-birthdays.dto";
import { UpdateBirthdayDto } from "./dto/update-birthday.dto";

@Injectable()
export class BirthdaysService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(userId: string) {
    return this.prisma.birthday.findMany({
      include: birthdayInclude,
      orderBy: [{ month: "asc" }, { day: "asc" }, { name: "asc" }],
      where: { userId }
    });
  }

  create(userId: string, dto: CreateBirthdayDto) {
    assertValidDate(dto.day, dto.month, dto.year);

    return this.prisma.birthday.create({
      data: {
        day: dto.day,
        leadDays: dto.leadDays,
        month: dto.month,
        name: dto.name,
        note: dto.note,
        userId,
        year: dto.year
      },
      include: birthdayInclude
    });
  }

  /**
   * Adds many people at once, for example from the contacts. A person that exists already (same name ignoring case,
   * day and month) is skipped, also within the list itself. Dates that do not exist are counted as invalid.
   */
  async importMany(userId: string, dto: ImportBirthdaysDto) {
    const existing = await this.prisma.birthday.findMany({ select: { day: true, month: true, name: true }, where: { userId } });
    const known = new Set(existing.map((entry) => duplicateKey(entry)));
    const toCreate: ImportBirthdaysDto["entries"] = [];
    let invalid = 0;

    for (const entry of dto.entries) {
      if (birthdayDateError(entry.day, entry.month, entry.year)) {
        invalid++;
      } else if (!known.has(duplicateKey(entry))) {
        known.add(duplicateKey(entry));
        toCreate.push(entry);
      }
    }

    await this.prisma.birthday.createMany({
      data: toCreate.map((entry) => ({ day: entry.day, month: entry.month, name: entry.name.trim(), userId, year: entry.year }))
    });

    return { created: toCreate.length, invalid, skipped: dto.entries.length - toCreate.length - invalid };
  }

  async update(userId: string, id: string, dto: UpdateBirthdayDto) {
    const existing = await this.ensureExists(userId, id);

    assertValidDate(
      dto.day ?? existing.day,
      dto.month ?? existing.month,
      dto.year === undefined ? existing.year : dto.year
    );

    return this.prisma.birthday.update({
      data: this.toUpdateData(dto),
      include: birthdayInclude,
      where: { id }
    });
  }

  async remove(userId: string, id: string) {
    await this.ensureExists(userId, id);

    await this.prisma.birthday.delete({
      where: { id }
    });

    return { success: true };
  }

  private async ensureExists(userId: string, id: string) {
    const birthday = await this.prisma.birthday.findFirst({
      where: { id, userId }
    });

    if (!birthday) {
      throw new NotFoundException("Birthday not found");
    }

    return birthday;
  }

  private toUpdateData(dto: UpdateBirthdayDto): Prisma.BirthdayUpdateInput {
    const data: Prisma.BirthdayUpdateInput = {};

    if (dto.name !== undefined) data.name = dto.name;
    if (dto.day !== undefined) data.day = dto.day;
    if (dto.month !== undefined) data.month = dto.month;
    if (dto.year !== undefined) data.year = dto.year;
    if (dto.note !== undefined) data.note = dto.note;
    if (dto.leadDays !== undefined) data.leadDays = dto.leadDays;

    return data;
  }
}

const duplicateKey = (entry: { day: number; month: number; name: string }) => `${entry.month}-${entry.day}-${entry.name.trim().toLowerCase()}`;
