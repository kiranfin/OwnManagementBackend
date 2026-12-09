import { Body, Controller, Delete, Get, Param, ParseEnumPipe, Patch, Post, UseGuards } from "@nestjs/common";
import { Meal } from "@prisma/client";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { DayPipe } from "./day";
import { DiaryService } from "./diary.service";
import { AddWaterDto } from "./dto/add-water.dto";
import { CanteenEntryDto } from "./dto/canteen-entry.dto";
import { CopyEntriesDto } from "./dto/copy-entries.dto";
import { CreateEntryDto } from "./dto/create-entry.dto";
import { UpdateEntryDto } from "./dto/update-entry.dto";
import { WaterService } from "./water.service";

@UseGuards(JwtAuthGuard)
@Controller("nutrition")
export class DiaryController {
  constructor(
    private readonly diary: DiaryService,
    private readonly water: WaterService
  ) {}

  @Get("day/:day")
  getDay(@CurrentUser() user: AuthenticatedUser, @Param("day", DayPipe) day: string) {
    return this.diary.getDay(user.id, day);
  }

  @Delete("day/:day/meals/:meal")
  clearMeal(@CurrentUser() user: AuthenticatedUser, @Param("day", DayPipe) day: string, @Param("meal", new ParseEnumPipe(Meal)) meal: Meal) {
    return this.diary.clearMeal(user.id, day, meal);
  }

  @Post("entries")
  createEntry(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateEntryDto) {
    return this.diary.createEntry(user.id, dto);
  }

  @Post("entries/copy")
  copyEntries(@CurrentUser() user: AuthenticatedUser, @Body() dto: CopyEntriesDto) {
    return this.diary.copyEntries(user.id, dto);
  }

  @Post("entries/canteen")
  createCanteenEntry(@CurrentUser() user: AuthenticatedUser, @Body() dto: CanteenEntryDto) {
    return this.diary.createCanteenEntry(user.id, dto);
  }

  @Patch("entries/:id")
  updateEntry(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateEntryDto) {
    return this.diary.updateEntry(user.id, id, dto);
  }

  @Delete("entries/:id")
  removeEntry(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.diary.removeEntry(user.id, id);
  }

  @Post("water")
  addWater(@CurrentUser() user: AuthenticatedUser, @Body() dto: AddWaterDto) {
    return this.water.add(user.id, dto);
  }

  @Delete("water/:id")
  removeWater(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.water.remove(user.id, id);
  }
}
