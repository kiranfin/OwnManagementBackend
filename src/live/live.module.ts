import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { LiveGateway } from "./live.gateway";
import { LiveHubService } from "./live-hub.service";

/** Push from the backend to the open app, see `LiveHubService`. */
@Module({
  exports: [LiveHubService],
  imports: [AuthModule],
  providers: [LiveGateway, LiveHubService]
})
export class LiveModule {}
