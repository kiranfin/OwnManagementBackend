import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { HouseholdsModule } from "../households/households.module";
import { ShoppingController } from "./shopping.controller";
import { ShoppingService } from "./shopping.service";

@Module({
  imports: [AuthModule, HouseholdsModule],
  controllers: [ShoppingController],
  providers: [ShoppingService]
})
export class ShoppingModule {}
