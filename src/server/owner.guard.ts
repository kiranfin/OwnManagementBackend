import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthenticatedUser } from "../auth/types/authenticated-user.type";

/**
 * Only the emails in OWNER_EMAILS may use the server module. Registration is open, so without this every
 * account could read server data and let the server call any URL (health checks) inside its network.
 * Must run after JwtAuthGuard, which puts the user on the request.
 */
@Injectable()
export class OwnerGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();

    if (!isOwner(this.config, request.user)) {
      throw new ForbiddenException("Das Server-Modul ist nur für den Owner-Account freigeschaltet");
    }

    return true;
  }
}

export function isOwner(config: ConfigService, user: AuthenticatedUser | undefined) {
  const owners = config.get<string[]>("OWNER_EMAILS") ?? [];
  return Boolean(user && owners.includes(user.email.toLowerCase()));
}
