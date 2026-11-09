import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { TransitController } from "./transit.controller";
import { TransitService } from "./transit.service";

@Module({
  controllers: [TransitController],
  imports: [AuthModule, PrismaModule],
  providers: [TransitService]
})
export class TransitModule {}
