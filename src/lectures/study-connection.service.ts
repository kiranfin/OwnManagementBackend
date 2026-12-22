import { BadRequestException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../prisma/prisma.service";
import { SaveStudyConnectionDto } from "./dto/save-study-connection.dto";
import { addressRules, studyAddress } from "./study-address";
import { StudyAssignService } from "./study-assign.service";
import { StudyError } from "./study-error";
import { StudyOverview } from "./study-overview.parser";
import { storeOverview } from "./study-store";
import { StudyClient } from "./study.client";

/** Connecting and disconnecting the KiranfinStudy server of a user. */
@Injectable()
export class StudyConnectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly client: StudyClient,
    private readonly assignment: StudyAssignService,
    private readonly config: ConfigService
  ) {}

  /** Saves the connection only when Study could be read with it. */
  async connect(userId: string, { key, url }: SaveStudyConnectionDto): Promise<void> {
    const baseUrl = studyAddress(url, addressRules(this.config));
    const overview = await this.read(baseUrl, key);
    const now = new Date();
    const data = { baseUrl, lastAttemptAt: now, lastError: null, lastSuccessAt: now, progressAt: overview.progressAt, readKey: key };

    await this.prisma.$transaction(async (tx) => {
      await tx.studyConnection.upsert({ create: { ...data, userId }, update: data, where: { userId } });
      await storeOverview(tx, userId, overview);
    });
    await this.assignment.assign(userId, now);
  }

  async disconnect(userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.studyConnection.deleteMany({ where: { userId } }),
      this.prisma.studySubject.deleteMany({ where: { userId } })
    ]);
  }

  /** A refused key is a 400, a 401 would make the app think its own login ended. */
  private async read(baseUrl: string, key: string): Promise<StudyOverview> {
    try {
      return await this.client.overview(baseUrl, key);
    } catch (error) {
      if (error instanceof StudyError) throw new BadRequestException(error.message);
      throw error;
    }
  }
}
