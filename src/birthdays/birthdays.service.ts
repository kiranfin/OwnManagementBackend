import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateBirthdayDto } from "./dto/create-birthday.dto";
import { UpdateBirthdayDto } from "./dto/update-birthday.dto";

function isLeapYear(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Feb 29 is allowed without a year, with a year it must be a leap year. */
function assertValidDate(day: number, month: number, year: number | null | undefined) {
  const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

  if (day > daysInMonth) {
    throw new BadRequestException(`Invalid date: day ${day} does not exist in month ${month}`);
  }

  if (month === 2 && day === 29 && year != null && !isLeapYear(year)) {
    throw new BadRequestException(`Invalid date: ${year} is not a leap year`);
  }
}

@Injectable()
export class BirthdaysService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(userId: string) {
    return this.prisma.birthday.findMany({
      orderBy: [{ month: "asc" }, { day: "asc" }, { name: "asc" }],
      where: { userId }
    });
  }

  create(userId: string, dto: CreateBirthdayDto) {
    assertValidDate(dto.day, dto.month, dto.year);

    return this.prisma.birthday.create({
      data: {
        day: dto.day,
        month: dto.month,
        name: dto.name,
        note: dto.note,
        userId,
        year: dto.year
      }
    });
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

    return data;
  }
}
