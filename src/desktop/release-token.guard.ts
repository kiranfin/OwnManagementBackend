import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Request } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { AppEnv } from "../config/env.validation";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Lets the release job of GitHub upload an installer: `Authorization: Bearer <DESKTOP_RELEASE_TOKEN>`. */
@Injectable()
export class ReleaseTokenGuard implements CanActivate {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  canActivate(context: ExecutionContext) {
    const expected = this.config.get("DESKTOP_RELEASE_TOKEN", { infer: true });
    if (!expected) throw new ServiceUnavailableException("DESKTOP_RELEASE_TOKEN is not set on the server");

    const [type, token] = context.switchToHttp().getRequest<Request>().headers.authorization?.split(" ") ?? [];
    // Comparing digests keeps the comparison constant in time for any length.
    if (type !== "Bearer" || !token || !timingSafeEqual(digest(token), digest(expected))) {
      throw new UnauthorizedException("The release token is wrong");
    }
    return true;
  }
}
