import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PushController } from "./push.controller";
import { PushService } from "./push.service";
import { SharedEventsService } from "./shared-events.service";

@Module({
  imports: [AuthModule],
  controllers: [PushController],
  providers: [PushService, SharedEventsService],
  exports: [PushService, SharedEventsService]
})
export class PushModule {}
