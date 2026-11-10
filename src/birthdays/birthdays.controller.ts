import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { BirthdaysService } from "./birthdays.service";
import { CreateBirthdayDto } from "./dto/create-birthday.dto";
import { UpdateBirthdayDto } from "./dto/update-birthday.dto";

@UseGuards(JwtAuthGuard)
@Controller("birthdays")
export class BirthdaysController {
  constructor(private readonly birthdaysService: BirthdaysService) {}

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.birthdaysService.findAll(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBirthdayDto) {
    return this.birthdaysService.create(user.id, dto);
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
