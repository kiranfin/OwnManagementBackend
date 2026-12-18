import { Controller, Get, Header, Param, StreamableFile, UseGuards } from "@nestjs/common";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { AvatarService } from "./avatar.service";
import { AuthenticatedUser } from "./types/authenticated-user.type";

/** Reads a profile picture. Uploading and removing your own one is `POST` and `DELETE /auth/me/avatar`. */
@Controller("users")
@UseGuards(JwtAuthGuard)
export class AvatarController {
  constructor(private readonly avatarService: AvatarService) {}

  @Get(":id/avatar")
  @Header("Cache-Control", "private, max-age=86400")
  @Header("X-Content-Type-Options", "nosniff")
  async get(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    const avatar = await this.avatarService.read(user.id, id);

    return new StreamableFile(avatar.data, { disposition: "inline", type: avatar.mimeType });
  }
}
