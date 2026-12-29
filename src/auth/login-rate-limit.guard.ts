import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Request } from "express";
import { IpRateLimit } from "../common/ip-rate-limit";

/** Limits login tries per IP, so passwords cannot be guessed. */
@Injectable()
export class LoginRateLimitGuard implements CanActivate {
  constructor(private readonly rateLimit: IpRateLimit) {}

  canActivate(context: ExecutionContext): boolean {
    this.rateLimit.consume(context.switchToHttp().getRequest<Request>().ip ?? "unknown");
    return true;
  }
}
