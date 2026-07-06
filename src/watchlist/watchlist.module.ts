import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { WatchlistController } from "./watchlist.controller";
import { WatchlistService } from "./watchlist.service";

@Module({
  controllers: [WatchlistController],
  imports: [PrismaModule],
  providers: [WatchlistService]
})
export class WatchlistModule {}
