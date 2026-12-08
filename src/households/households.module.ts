import { Module } from "@nestjs/common";
import { PushModule } from "../push/push.module";
import { AuthModule } from "../auth/auth.module";
import { AccessService } from "./access.service";
import { HouseholdsController } from "./households.controller";
import { HouseholdsService } from "./households.service";

@Module({
  imports: [AuthModule, PushModule],
  controllers: [HouseholdsController],
  providers: [AccessService, HouseholdsService],
  exports: [AccessService]
})
export class HouseholdsModule {}
