import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { BirthdayGiftsService } from "./birthday-gifts.service";
import { BirthdaysService } from "./birthdays.service";
import { ClearGiftsQueryDto, CreateGiftDto, UpdateGiftDto } from "./dto/gift.dto";
import { ImportBirthdaysDto } from "./dto/import-birthdays.dto";
import { CreateBirthdayDto } from "./dto/create-birthday.dto";
import { UpdateBirthdayDto } from "./dto/update-birthday.dto";

@UseGuards(JwtAuthGuard)
@Controller("birthdays")
export class BirthdaysController {
  constructor(
    private readonly birthdaysService: BirthdaysService,
    private readonly giftsService: BirthdayGiftsService
  ) {}

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.birthdaysService.findAll(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBirthdayDto) {
    return this.birthdaysService.create(user.id, dto);
  }

  @Post("import")
  importMany(@CurrentUser() user: AuthenticatedUser, @Body() dto: ImportBirthdaysDto) {
    return this.birthdaysService.importMany(user.id, dto);
  }

  @Patch("gifts/:id")
  updateGift(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateGiftDto) {
    return this.giftsService.update(user.id, id, dto);
  }

  @Delete("gifts/:id")
  removeGift(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.giftsService.remove(user.id, id);
  }

  @Post(":id/gifts")
  createGift(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: CreateGiftDto) {
    return this.giftsService.create(user.id, id, dto);
  }

  @Delete(":id/gifts")
  removeDoneGifts(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Query() query: ClearGiftsQueryDto) {
    if (query.done !== "true") throw new BadRequestException("Only done=true is supported");

    return this.giftsService.removeDone(user.id, id);
  }

  @Patch(":id")
  update(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: UpdateBirthdayDto) {
    return this.birthdaysService.update(user.id, id, dto);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.birthdaysService.remove(user.id, id);
  }
}
