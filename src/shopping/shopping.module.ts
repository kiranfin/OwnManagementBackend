import { Module } from "@nestjs/common";
import { PushModule } from "../push/push.module";
import { AuthModule } from "../auth/auth.module";
import { HouseholdsModule } from "../households/households.module";
import { ShoppingController } from "./shopping.controller";
import { ShoppingService } from "./shopping.service";

@Module({
  imports: [AuthModule, HouseholdsModule, PushModule],
  controllers: [ShoppingController],
  providers: [ShoppingService]
})
export class ShoppingModule {}
