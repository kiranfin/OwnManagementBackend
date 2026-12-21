import { Body, Controller, Delete, Get, Param, Put, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../../auth/types/authenticated-user.type";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { DayPipe } from "../day";
import { ActivityRangeQueryDto } from "../dto/body.dto";
import { SleepNightDto } from "../dto/sleep.dto";
import { SleepService } from "./sleep.service";

/** Sleep nights of the Health module. Private to the user. */
@UseGuards(JwtAuthGuard)
@Controller("nutrition/sleep")
export class SleepController {
  constructor(private readonly sleep: SleepService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ActivityRangeQueryDto) {
    return this.sleep.list(user.id, query);
  }

  @Put(":day")
  put(@CurrentUser() user: AuthenticatedUser, @Param("day", DayPipe) day: string, @Body() dto: SleepNightDto) {
    return this.sleep.put(user.id, day, dto);
  }

  @Delete(":day")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("day", DayPipe) day: string) {
    return this.sleep.remove(user.id, day);
  }
}
