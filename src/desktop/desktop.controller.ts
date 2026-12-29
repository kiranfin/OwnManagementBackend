import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FileInterceptor } from "@nestjs/platform-express";
import { Request, Response } from "express";
import { createReadStream } from "node:fs";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { AppEnv } from "../config/env.validation";
import { publicBaseUrl } from "../server/public-base-url";
import { DesktopReleaseStore, installerName } from "./desktop-release.store";
import { PublishReleaseDto } from "./dto/publish-release.dto";
import { UpdateQueryDto } from "./dto/update-query.dto";
import { ReleaseTokenGuard } from "./release-token.guard";
import { compareVersions } from "./release-version";

const INSTALLER_MAX_BYTES = 100 * 1024 * 1024;

/**
 * Updates of the Windows app. Reading needs a login because the program contains the key of the CoC backend, uploading
 * needs the release token.
 */
@Controller("desktop")
export class DesktopController {
  constructor(
    private readonly releases: DesktopReleaseStore,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  /** The answer of the Tauri updater: the newest release, or 204 when the app is up to date. */
  @UseGuards(JwtAuthGuard)
  @Get("update")
  async update(@Query() query: UpdateQueryDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const latest = await this.releases.latest();
    if (!latest || compareVersions(latest.version, query.current_version) <= 0) {
      response.status(HttpStatus.NO_CONTENT);
      return;
    }

    const base = publicBaseUrl(this.config.get("PUBLIC_BASE_URL", { infer: true }), request);
    return {
      notes: latest.notes,
      pub_date: latest.publishedAt,
      signature: latest.signature,
      url: `${base}/api/desktop/download/${installerName(latest.version)}`,
      version: latest.version
    };
  }

  @UseGuards(JwtAuthGuard)
  @Get("download/:file")
  async download(@Param("file") fileName: string) {
    const installer = await this.releases.installer(fileName);
    if (!installer) throw new NotFoundException("Diese Version gibt es nicht");

    return new StreamableFile(createReadStream(installer.path), {
      disposition: `attachment; filename="${fileName}"`,
      length: installer.size,
      type: "application/octet-stream"
    });
  }

  @UseGuards(ReleaseTokenGuard)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: INSTALLER_MAX_BYTES } }))
  @Post("releases")
  async publish(@Body() dto: PublishReleaseDto, @UploadedFile() file?: Express.Multer.File) {
    if (!file?.size) throw new BadRequestException("The installer is missing (field `file`)");

    await this.releases.save({ notes: dto.notes ?? "", signature: dto.signature.trim(), version: dto.version }, file.buffer);
    return { version: dto.version };
  }
}
