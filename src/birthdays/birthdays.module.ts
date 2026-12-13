import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { BirthdayGiftsService } from "./birthday-gifts.service";
import { BirthdaysController } from "./birthdays.controller";
import { BirthdaysService } from "./birthdays.service";

@Module({
  imports: [AuthModule],
  controllers: [BirthdaysController],
  providers: [BirthdayGiftsService, BirthdaysService]
})
export class BirthdaysModule {}
