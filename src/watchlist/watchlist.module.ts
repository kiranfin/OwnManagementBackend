import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { WatchlistController } from "./watchlist.controller";
import { WatchlistService } from "./watchlist.service";

@Module({
  controllers: [WatchlistController],
  imports: [AuthModule, PrismaModule],
  providers: [WatchlistService]
})
export class WatchlistModule {}
