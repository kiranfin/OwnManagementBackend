import { Body, Controller, Delete, Get, Param, Post, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { JoinHouseholdDto } from "./dto/join-household.dto";
import { HouseholdsService } from "./households.service";

@UseGuards(JwtAuthGuard)
@Controller("households")
export class HouseholdsController {
  constructor(private readonly householdsService: HouseholdsService) {}

  @Get("me")
  getMine(@CurrentUser() user: AuthenticatedUser) {
    return this.householdsService.getMine(user.id);
  }

  @Post("invites")
  createInvite(@CurrentUser() user: AuthenticatedUser) {
    return this.householdsService.createInvite(user.id);
  }

  @Get("invites/:code")
  previewInvite(@CurrentUser() user: AuthenticatedUser, @Param("code") code: string) {
    return this.householdsService.previewInvite(user.id, code);
  }

  @Post("join")
  join(@CurrentUser() user: AuthenticatedUser, @Body() dto: JoinHouseholdDto) {
    return this.householdsService.join(user.id, dto.code);
  }

  @Post("leave")
  leave(@CurrentUser() user: AuthenticatedUser) {
    return this.householdsService.leave(user.id);
  }

  @Delete("members/:userId")
  removeMember(@CurrentUser() user: AuthenticatedUser, @Param("userId") memberUserId: string) {
    return this.householdsService.removeMember(user.id, memberUserId);
  }
}
