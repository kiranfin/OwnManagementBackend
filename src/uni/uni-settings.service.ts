import { Injectable } from "@nestjs/common";
import { UniSettings } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { UpdateUniSettingsDto } from "./dto/update-uni-settings.dto";

/** Per user switches of the Uni module. The row is created with its defaults on first use. */
@Injectable()
export class UniSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  get(userId: string): Promise<UniSettings> {
    return this.prisma.uniSettings.upsert({ create: { userId }, update: {}, where: { userId } });
  }

  update(userId: string, dto: UpdateUniSettingsDto): Promise<UniSettings> {
    return this.prisma.uniSettings.upsert({ create: { ...dto, userId }, update: dto, where: { userId } });
  }
}
