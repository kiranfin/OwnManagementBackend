import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma, SleepNight } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { ActivityRangeQueryDto } from "../dto/body.dto";
import { SleepNightDto } from "../dto/sleep.dto";
import { daysBetween } from "../day";
import { nightProblem, shouldWriteNight } from "./sleep-merge";

const MAX_SLEEP_DAYS = 400;

/** An optional list as a JSON column value: a missing list is stored as database null. */
function jsonOrNull(list: object[] | undefined) {
  return list ? (list as unknown as Prisma.InputJsonValue) : Prisma.JsonNull;
}

/** A stored night as the app gets it. */
export type SleepNightView = {
  asleepMin: number;
  awakenings: unknown;
  awakeMin: number;
  bedAt: string;
  confidence: SleepNight["confidence"];
  corrected: boolean;
  day: string;
  firstApp: string | null;
  ignored: boolean;
  phoneBedAt: string | null;
  phoneWakeAt: string | null;
  preSleepApps: unknown;
  preSleepMin: number | null;
  source: SleepNight["source"];
  stages: unknown;
  wakeAt: string;
};

export function toSleepView(night: SleepNight): SleepNightView {
  return {
    asleepMin: night.asleepMin,
    awakenings: night.awakenings,
    awakeMin: night.awakeMin,
    bedAt: night.bedAt.toISOString(),
    confidence: night.confidence,
    corrected: night.corrected,
    day: night.day,
    firstApp: night.firstApp,
    ignored: night.ignored,
    phoneBedAt: night.phoneBedAt?.toISOString() ?? null,
    phoneWakeAt: night.phoneWakeAt?.toISOString() ?? null,
    preSleepApps: night.preSleepApps,
    preSleepMin: night.preSleepMin,
    source: night.source,
    stages: night.stages,
    wakeAt: night.wakeAt.toISOString()
  };
}

/** Nights of the user: one per wake day. Only summaries are stored, never raw usage events. */
@Injectable()
export class SleepService {
  constructor(private readonly prisma: PrismaService) {}

  /** Nights of the range that have any, oldest first. */
  async list(userId: string, range: ActivityRangeQueryDto) {
    if (daysBetween(range.from, range.to) + 1 > MAX_SLEEP_DAYS) {
      throw new BadRequestException(`Höchstens ${MAX_SLEEP_DAYS} Tage auf einmal`);
    }
    const rows = await this.prisma.sleepNight.findMany({ orderBy: { day: "asc" }, where: { day: { gte: range.from, lte: range.to }, userId } });
    return rows.map(toSleepView);
  }

  /** Stores the night, or answers the stored one when it must stay (see `shouldWriteNight`). */
  async put(userId: string, day: string, dto: SleepNightDto) {
    const bedAt = new Date(dto.bedAt);
    const wakeAt = new Date(dto.wakeAt);
    const problem = nightProblem(day, { asleepMin: dto.asleepMin, awakeMin: dto.awakeMin, bedAt, wakeAt });
    if (problem) throw new BadRequestException(problem);

    const incoming = { clientId: dto.clientId, corrected: dto.corrected === true || dto.ignored === true, ignored: dto.ignored === true, source: dto.source };
    const existing = await this.prisma.sleepNight.findUnique({ where: { userId_day: { day, userId } } });
    if (existing && !shouldWriteNight(existing, incoming)) return toSleepView(existing);

    const data = {
      asleepMin: dto.asleepMin,
      awakeMin: dto.awakeMin,
      awakenings: dto.awakenings as unknown as Prisma.InputJsonValue,
      bedAt,
      clientId: dto.clientId,
      confidence: dto.confidence,
      corrected: incoming.corrected,
      firstApp: dto.firstApp ?? null,
      ignored: incoming.ignored,
      phoneBedAt: dto.phoneBedAt ? new Date(dto.phoneBedAt) : null,
      phoneWakeAt: dto.phoneWakeAt ? new Date(dto.phoneWakeAt) : null,
      preSleepApps: jsonOrNull(dto.preSleepApps),
      preSleepMin: dto.preSleepMin ?? null,
      source: dto.source,
      stages: jsonOrNull(dto.stages),
      wakeAt
    };
    const saved = await this.prisma.sleepNight.upsert({ create: { ...data, day, userId }, update: data, where: { userId_day: { day, userId } } });
    return toSleepView(saved);
  }

  /** Removes the night, so the next sync may detect it again. */
  async remove(userId: string, day: string) {
    await this.prisma.sleepNight.deleteMany({ where: { day, userId } });
  }
}
