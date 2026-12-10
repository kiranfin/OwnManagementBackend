import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CombosService } from "./combos.service";
import { CreateComboDto, LogComboDto } from "./dto/combo.dto";

@UseGuards(JwtAuthGuard)
@Controller("nutrition/combos")
export class CombosController {
  constructor(private readonly combos: CombosService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.combos.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateComboDto) {
    return this.combos.create(user.id, dto);
  }

  @Patch(":id")
  update(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: CreateComboDto) {
    return this.combos.update(user.id, id, dto);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.combos.remove(user.id, id);
  }

  @Post(":id/log")
  log(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body() dto: LogComboDto) {
    return this.combos.log(user.id, id, dto);
  }
}
