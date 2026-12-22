import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { StudyConnection } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { STUDY_SYNC_COOLDOWN_MS } from "./lectures.constants";
import { addressRules, studyAddress } from "./study-address";
import { StudyAssignService } from "./study-assign.service";
import { StudyError } from "./study-error";
import { storeOverview } from "./study-store";
import { StudyClient } from "./study.client";

/** Refreshes the stored state from Study when the app asks, there is no scheduler. */
@Injectable()
export class StudySyncService {
  private readonly running = new Map<string, Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: StudyClient,
    private readonly assignment: StudyAssignService,
    private readonly config: ConfigService
  ) {}

  /** One run per user at a time, a second request waits for the running one. */
  sync(userId: string): Promise<void> {
    const current = this.running.get(userId);
    if (current) return current;

    const run = this.read(userId)
      .then(() => this.assignment.assign(userId))
      .finally(() => this.running.delete(userId));
    this.running.set(userId, run);

    return run;
  }

  /** A failure keeps the stored subjects and only notes the code. */
  private async read(userId: string): Promise<void> {
    const connection = await this.prisma.studyConnection.findUnique({ where: { userId } });
    const now = new Date();
    if (!connection || (connection.lastAttemptAt && now.getTime() - connection.lastAttemptAt.getTime() < STUDY_SYNC_COOLDOWN_MS)) return;

    // Only the connection that was read is written to, it may have been changed or removed meanwhile.
    const same = { baseUrl: connection.baseUrl, readKey: connection.readKey, userId };

    try {
      const overview = await this.client.overview(this.allowedAddress(connection), connection.readKey);

      await this.prisma.$transaction(async (tx) => {
        const written = await tx.studyConnection.updateMany({
          data: { lastAttemptAt: now, lastError: null, lastSuccessAt: now, progressAt: overview.progressAt },
          where: same
        });
        if (written.count > 0) await storeOverview(tx, userId, overview);
      });
    } catch (error) {
      if (!(error instanceof StudyError)) throw error;
      await this.prisma.studyConnection.updateMany({ data: { lastAttemptAt: now, lastError: error.code }, where: same });
    }
  }

  /** The list of allowed hosts may have changed since the address was saved. */
  private allowedAddress({ baseUrl }: StudyConnection): string {
    try {
      return studyAddress(baseUrl, addressRules(this.config));
    } catch {
      throw new StudyError("unreachable");
    }
  }
}
