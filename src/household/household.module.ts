import { Module } from "@nestjs/common";
import { PushModule } from "../push/push.module";
import { AuthModule } from "../auth/auth.module";
import { HouseholdsModule } from "../households/households.module";
import { HouseholdCompletionService } from "./household-completion.service";
import { HouseholdController } from "./household.controller";
import { HouseholdService } from "./household.service";

@Module({
  imports: [AuthModule, HouseholdsModule, PushModule],
  controllers: [HouseholdController],
  providers: [HouseholdCompletionService, HouseholdService]
})
export class HouseholdModule {}
