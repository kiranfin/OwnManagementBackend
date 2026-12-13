import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { WatchLookupService } from "./lookup/watch-lookup.service";
import { WatchSyncScheduler } from "./sync/watch-sync.scheduler";
import { WatchSyncService } from "./sync/watch-sync.service";
import { WatchlistController } from "./watchlist.controller";
import { WatchlistService } from "./watchlist.service";

@Module({
  controllers: [WatchlistController],
  imports: [AuthModule, PrismaModule],
  providers: [WatchlistService, WatchLookupService, WatchSyncService, WatchSyncScheduler]
})
export class WatchlistModule {}
