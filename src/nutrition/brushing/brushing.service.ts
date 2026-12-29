import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { BrushingSession, BrushingSource, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { daysBetween } from "../day";
import { ActivityRangeQueryDto } from "../dto/body.dto";
import { BrushingDto } from "../dto/brushing.dto";
import { isUniqueViolation } from "../prisma-errors";
import { MANUAL_MATCH_MS, replacedManual, shouldExtend } from "./brushing-merge";

const MAX_BRUSHING_DAYS = 400;

/** A stored brushing as the app gets it. */
export function toBrushingView(session: BrushingSession) {
  return {
    avgPressureMn: session.avgPressureMn,
    batteryEnd: session.batteryEnd,
    clientId: session.clientId,
    day: session.day,
    durationSec: session.durationSec,
    highPressureSec: session.highPressureSec,
    id: session.id,
    lowPressureSec: session.lowPressureSec,
    maxPressureMn: session.maxPressureMn,
    mode: session.mode,
    source: session.source,
    startedAt: session.startedAt.toISOString()
  };
}

/** The values a repeated read of the brush may change. */
function measured(dto: BrushingDto) {
  return {
    avgPressureMn: dto.avgPressureMn ?? null,
    batteryEnd: dto.batteryEnd ?? null,
    durationSec: dto.durationSec,
    highPressureSec: dto.highPressureSec ?? null,
    lowPressureSec: dto.lowPressureSec ?? null,
    maxPressureMn: dto.maxPressureMn ?? null,
    mode: dto.mode ?? null
  };
}

/** Brushings of the user, read from the toothbrush or typed in. */
@Injectable()
export class BrushingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Brushings of the range without the deleted ones, oldest first. */
  async list(userId: string, range: ActivityRangeQueryDto) {
    if (daysBetween(range.from, range.to) + 1 > MAX_BRUSHING_DAYS) {
      throw new BadRequestException(`Höchstens ${MAX_BRUSHING_DAYS} Tage auf einmal`);
    }
    const rows = await this.prisma.brushingSession.findMany({
      orderBy: { startedAt: "asc" },
      where: { day: { gte: range.from, lte: range.to }, deletedAt: null, userId }
    });
    return rows.map(toBrushingView);
  }

  /**
   * Stores a brushing. `session` is null when the user deleted it before, `replacedId` names the typed
   * entry that a session of the brush took the place of.
   */
  async add(userId: string, dto: BrushingDto) {
    const where = { userId_clientId: { clientId: dto.clientId, userId } };
    const existing = await this.prisma.brushingSession.findUnique({ where });
    if (existing) return this.repeat(existing, dto);

    try {
      return await this.create(userId, dto);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // A replay raced with the first request: the session exists now.
      return this.repeat(await this.prisma.brushingSession.findUniqueOrThrow({ where }), dto);
    }
  }

  /** Marks the brushing as deleted, the row stays so that the brush cannot bring it back. */
  async remove(userId: string, id: string) {
    const session = await this.prisma.brushingSession.findFirst({ where: { id, userId } });
    if (!session) throw new NotFoundException("Eintrag nicht gefunden");
    if (!session.deletedAt) await this.prisma.brushingSession.update({ data: { deletedAt: new Date() }, where: { id } });
  }

  private async repeat(stored: BrushingSession, dto: BrushingDto) {
    if (stored.deletedAt) return { replacedId: null, session: null };
    if (!shouldExtend(stored, dto)) return { replacedId: null, session: toBrushingView(stored) };

    const updated = await this.prisma.brushingSession.update({ data: measured(dto), where: { id: stored.id } });
    return { replacedId: null, session: toBrushingView(updated) };
  }

  private create(userId: string, dto: BrushingDto) {
    const startedAt = new Date(dto.startedAt);
    const data = { ...measured(dto), clientId: dto.clientId, day: dto.day, source: dto.source, startedAt, userId };

    return this.prisma.$transaction(async (tx) => {
      const session = await tx.brushingSession.create({ data });
      const replacedId = dto.source === BrushingSource.BRUSH ? await this.replaceManual(tx, userId, startedAt) : null;
      return { replacedId, session: toBrushingView(session) };
    });
  }

  private async replaceManual(tx: Prisma.TransactionClient, userId: string, startedAt: Date) {
    const manuals = await tx.brushingSession.findMany({
      where: {
        deletedAt: null,
        source: BrushingSource.MANUAL,
        startedAt: { gte: new Date(startedAt.getTime() - MANUAL_MATCH_MS), lte: new Date(startedAt.getTime() + MANUAL_MATCH_MS) },
        userId
      }
    });
    const replaced = replacedManual(manuals, startedAt);
    if (replaced) await tx.brushingSession.update({ data: { deletedAt: new Date() }, where: { id: replaced.id } });
    return replaced?.id ?? null;
  }
}
