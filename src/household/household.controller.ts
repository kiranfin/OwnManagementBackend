import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CreateHouseholdTaskDto } from "./dto/create-household-task.dto";
import { ListCompletionsQueryDto } from "./dto/list-completions-query.dto";
import { UpdateHouseholdTaskDto } from "./dto/update-household-task.dto";
import { HouseholdCompletionService } from "./household-completion.service";
import { HouseholdService } from "./household.service";

@UseGuards(JwtAuthGuard)
@Controller("household")
export class HouseholdController {
  constructor(
    private readonly householdService: HouseholdService,
    private readonly completionService: HouseholdCompletionService
  ) {}

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.householdService.findAll(user.id);
  }

  @Get(":id")
  findOne(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.householdService.findOne(user.id, id);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateHouseholdTaskDto) {
    return this.householdService.create(user.id, dto);
  }

  @Patch(":id")
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @Body() dto: UpdateHouseholdTaskDto
  ) {
    return this.householdService.update(user.id, id, dto);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.householdService.remove(user.id, id);
  }

  @Patch(":id/complete")
  complete(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.completionService.complete(user.id, id);
  }

  @Get(":id/completions")
  completions(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id") id: string,
    @Query() query: ListCompletionsQueryDto
  ) {
    return this.completionService.listCompletions(user.id, id, query);
  }
}
