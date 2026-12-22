import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { LecturesController } from "./lectures.controller";
import { LecturesService } from "./lectures.service";
import { StudyAssignService } from "./study-assign.service";
import { StudyConnectionService } from "./study-connection.service";
import { StudySyncService } from "./study-sync.service";
import { StudyClient } from "./study.client";

/** "Vorlesungen": the lectures of KiranfinStudy on the lecture dates of the Uni module. */
@Module({
  controllers: [LecturesController],
  imports: [AuthModule, PrismaModule],
  providers: [LecturesService, StudyAssignService, StudyClient, StudyConnectionService, StudySyncService]
})
export class LecturesModule {}
