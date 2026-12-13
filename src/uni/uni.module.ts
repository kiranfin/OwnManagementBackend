import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { PushModule } from "../push/push.module";
import { UniCoursesService } from "./uni-courses.service";
import { UniEventsService } from "./uni-events.service";
import { UniFeedClient } from "./uni-feed.client";
import { UniFeedsService } from "./uni-feeds.service";
import { UniLinksService } from "./uni-links.service";
import { UniSettingsService } from "./uni-settings.service";
import { UniSyncScheduler } from "./uni-sync.scheduler";
import { UniSyncService } from "./uni-sync.service";
import { UniTodayService } from "./uni-today.service";
import { UniController } from "./uni.controller";

@Module({
  controllers: [UniController],
  imports: [AuthModule, PrismaModule, PushModule],
  providers: [
    UniCoursesService,
    UniEventsService,
    UniFeedClient,
    UniFeedsService,
    UniLinksService,
    UniSettingsService,
    UniSyncScheduler,
    UniSyncService,
    UniTodayService
  ]
})
export class UniModule {}
