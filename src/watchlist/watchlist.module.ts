import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { WatchLookupService } from "./lookup/watch-lookup.service";
import { WatchlistController } from "./watchlist.controller";
import { WatchlistService } from "./watchlist.service";

@Module({
  controllers: [WatchlistController],
  imports: [AuthModule, PrismaModule],
  providers: [WatchlistService, WatchLookupService]
})
export class WatchlistModule {}
