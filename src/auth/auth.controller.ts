import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Patch, Post, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { AuthService } from "./auth.service";
import { AVATAR_MAX_BYTES, AvatarService } from "./avatar.service";
import { LoginDto } from "./dto/login.dto";
import { PasswordCheckService } from "./password-check.service";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { RegisterDto } from "./dto/register.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { VerifyPasswordDto } from "./dto/verify-password.dto";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { AuthenticatedUser } from "./types/authenticated-user.type";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly avatarService: AvatarService,
    private readonly passwordCheck: PasswordCheckService
  ) {}

  @Post("register")
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post("login")
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post("refresh")
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  /** Asks for the password once more, for example before a forgotten Finanzen PIN is reset. 204 when right. */
  @UseGuards(JwtAuthGuard)
  @HttpCode(204)
  @Post("verify-password")
  async verifyPassword(@CurrentUser() user: AuthenticatedUser, @Body() dto: VerifyPasswordDto): Promise<void> {
    await this.passwordCheck.verify(user.id, dto.password);
  }

  @UseGuards(JwtAuthGuard)
  @Post("logout")
  logout(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logout(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.me(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post("me/avatar")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: AVATAR_MAX_BYTES } }))
  async setAvatar(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException("Es wurde keine Datei hochgeladen");
    await this.avatarService.set(user.id, file);
    return this.authService.me(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete("me/avatar")
  async removeAvatar(@CurrentUser() user: AuthenticatedUser) {
    await this.avatarService.remove(user.id);
    return this.authService.me(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch("me")
  updateMe(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.authService.updateMe(user.id, dto);
  }
}
