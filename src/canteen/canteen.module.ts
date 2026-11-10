import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CanteenController } from "./canteen.controller";
import { CanteenService } from "./canteen.service";

@Module({
  controllers: [CanteenController],
  imports: [AuthModule],
  providers: [CanteenService]
})
export class CanteenModule {}
