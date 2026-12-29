import { CanActivate, ForbiddenException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

/** New accounts are only possible while `ALLOW_REGISTRATION` is on, so a public address does not mean a public server. */
@Injectable()
export class RegistrationOpenGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(): boolean {
    if (!this.configService.get<boolean>("ALLOW_REGISTRATION")) {
      throw new ForbiddenException("Auf diesem Server können keine neuen Konten angelegt werden");
    }

    return true;
  }
}
