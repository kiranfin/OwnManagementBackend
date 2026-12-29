import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { hashRefreshToken, matchesRefreshToken } from "./refresh-token-hash";

/** A freshly signed refresh token and the moment it stops being valid. */
export type IssuedRefreshToken = { expiresAt: Date; token: string };

/** The signed in devices of a user. Each one has its own refresh token, so signing out on one leaves the others. */
@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  async start(userId: string, sessionId: string, issued: IssuedRefreshToken) {
    await this.prisma.userSession.create({
      data: { expiresAt: issued.expiresAt, id: sessionId, tokenHash: hashRefreshToken(issued.token), userId }
    });
  }

  /** Replaces the token of one session. A token that was already used, or whose session ended, is refused. */
  async rotate(userId: string, sessionId: string, usedToken: string, issued: IssuedRefreshToken) {
    const session = await this.prisma.userSession.findFirst({ where: { id: sessionId, userId } });

    if (!session || !(await matchesRefreshToken(usedToken, session.tokenHash))) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    // The old hash is part of the condition, so of two requests with the same token only one can win.
    const { count } = await this.prisma.userSession.updateMany({
      data: { expiresAt: issued.expiresAt, lastUsedAt: new Date(), tokenHash: hashRefreshToken(issued.token) },
      where: { id: session.id, tokenHash: session.tokenHash }
    });

    if (count === 0) {
      throw new UnauthorizedException("Invalid refresh token");
    }
  }

  async end(userId: string, sessionId: string) {
    await this.prisma.userSession.deleteMany({ where: { id: sessionId, userId } });
  }

  async removeExpired(userId: string) {
    await this.prisma.userSession.deleteMany({ where: { expiresAt: { lt: new Date() }, userId } });
  }
}
