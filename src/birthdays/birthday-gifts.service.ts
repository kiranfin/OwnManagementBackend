import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { MAX_GIFT_IDEAS_PER_BIRTHDAY } from "./birthday-include";
import { CreateGiftDto, UpdateGiftDto } from "./dto/gift.dto";

/** Gift ideas of a person. Every query goes through the birthday's owner. */
@Injectable()
export class BirthdayGiftsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, birthdayId: string, dto: CreateGiftDto) {
    await this.ensureBirthdayExists(userId, birthdayId);

    return this.prisma.$transaction(async (tx) => {
      const last = await tx.giftIdea.aggregate({ _count: true, _max: { position: true }, where: { birthdayId } });

      if (last._count >= MAX_GIFT_IDEAS_PER_BIRTHDAY) {
        throw new BadRequestException(`A person can have at most ${MAX_GIFT_IDEAS_PER_BIRTHDAY} gift ideas`);
      }

      return tx.giftIdea.create({
        data: {
          birthdayId,
          note: dto.note,
          position: (last._max.position ?? -1) + 1,
          priceCents: dto.priceCents,
          title: dto.title.trim(),
          url: dto.url
        }
      });
    });
  }

  async update(userId: string, id: string, dto: UpdateGiftDto) {
    await this.ensureGiftExists(userId, id);

    const data: Prisma.GiftIdeaUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.note !== undefined) data.note = dto.note;
    if (dto.url !== undefined) data.url = dto.url;
    if (dto.priceCents !== undefined) data.priceCents = dto.priceCents;
    if (dto.done !== undefined) {
      data.done = dto.done;
      data.doneAt = dto.done ? new Date() : null;
    }

    return this.prisma.giftIdea.update({ data, where: { id } });
  }

  async remove(userId: string, id: string) {
    await this.ensureGiftExists(userId, id);
    await this.prisma.giftIdea.delete({ where: { id } });

    return { success: true };
  }

  /** Removes the bought ideas of a person ("Abgehakte löschen"). */
  async removeDone(userId: string, birthdayId: string) {
    await this.ensureBirthdayExists(userId, birthdayId);
    const { count } = await this.prisma.giftIdea.deleteMany({ where: { birthdayId, done: true } });

    return { removed: count, success: true };
  }

  private async ensureBirthdayExists(userId: string, id: string) {
    const birthday = await this.prisma.birthday.findFirst({ select: { id: true }, where: { id, userId } });

    if (!birthday) throw new NotFoundException("Birthday not found");
  }

  private async ensureGiftExists(userId: string, id: string) {
    const gift = await this.prisma.giftIdea.findFirst({ select: { id: true }, where: { birthday: { userId }, id } });

    if (!gift) throw new NotFoundException("Gift idea not found");
  }
}
