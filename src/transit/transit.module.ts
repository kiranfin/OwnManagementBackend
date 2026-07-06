import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { TransitController } from "./transit.controller";
import { TransitService } from "./transit.service";

@Module({
  controllers: [TransitController],
  imports: [PrismaModule],
  providers: [TransitService]
})
export class TransitModule {}
