import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { DiscoveryService } from "./discovery.service";
import { HetznerService } from "./hetzner.service";
import { MonitoredServicesService } from "./monitored-services.service";
import { OwnerGuard } from "./owner.guard";
import { ServerAccessController, ServerController } from "./server.controller";
import { SystemStatsService } from "./system-stats.service";

@Module({
  controllers: [ServerAccessController, ServerController],
  imports: [AuthModule],
  providers: [DiscoveryService, HetznerService, MonitoredServicesService, OwnerGuard, SystemStatsService]
})
export class ServerModule {}
