import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../../auth/types/authenticated-user.type";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { ActivityRangeQueryDto } from "../dto/body.dto";
import { BrushingDto } from "../dto/brushing.dto";
import { BrushingService } from "./brushing.service";

/** Brushings of the Health module. Private to the user. */
@UseGuards(JwtAuthGuard)
@Controller("nutrition/brushing")
export class BrushingController {
  constructor(private readonly brushing: BrushingService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ActivityRangeQueryDto) {
    return this.brushing.list(user.id, query);
  }

  @Post()
  add(@CurrentUser() user: AuthenticatedUser, @Body() dto: BrushingDto) {
    return this.brushing.add(user.id, dto);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.brushing.remove(user.id, id);
  }
}
