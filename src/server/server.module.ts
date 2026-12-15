import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AgentBundleService } from "./agent-bundle.service";
import { AgentCommandsService } from "./agent-commands.service";
import { AgentController } from "./agent.controller";
import { AgentIngestService } from "./agent-ingest.service";
import { AgentTokenGuard } from "./agent-token.guard";
import { MonitoredServicesService } from "./monitored-services.service";
import { OwnerGuard } from "./owner.guard";
import { ServerAccessController, ServerController } from "./server.controller";
import { ServerDiscoveryService } from "./server-discovery.service";
import { ServerLiveStore } from "./server-live.store";
import { ServerMetricsService } from "./server-metrics.service";
import { ServerOverviewService } from "./server-overview.service";
import { ServersController } from "./servers.controller";
import { ServersService } from "./servers.service";

@Module({
  controllers: [AgentController, ServerAccessController, ServerController, ServersController],
  imports: [AuthModule],
  providers: [
    AgentBundleService,
    AgentCommandsService,
    AgentIngestService,
    AgentTokenGuard,
    MonitoredServicesService,
    OwnerGuard,
    ServerDiscoveryService,
    ServerLiveStore,
    ServerMetricsService,
    ServerOverviewService,
    ServersService
  ]
})
export class ServerModule {}
