import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, JwtSignOptions } from "@nestjs/jwt";
import { Prisma } from "@prisma/client";
import { compare, hash } from "bcryptjs";
import { randomUUID } from "node:crypto";
import { avatarUrlOf } from "../common/person";
import { PrismaService } from "../prisma/prisma.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { matchesRefreshToken } from "./refresh-token-hash";
import { IssuedRefreshToken, SessionService } from "./session.service";
import { AuthenticatedUser } from "./types/authenticated-user.type";
import { JwtPayload } from "./types/jwt-payload.type";

type AuthUser = {
  avatarUrl: string | null;
  id: string;
  email: string;
  displayName: string | null;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService
  ) {}

  async register(dto: RegisterDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() }
    });

    if (existingUser) {
      throw new ConflictException("Email is already registered");
    }

    const passwordHash = await hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        displayName: dto.displayName,
        email: dto.email.toLowerCase(),
        passwordHash
      },
      select: this.userSelect()
    });

    return this.startSession(this.toAuthUser(user));
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      include: { avatar: { select: { updatedAt: true } } },
      where: { email: dto.email.toLowerCase() }
    });

    if (!user) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const passwordMatches = await compare(dto.password, user.passwordHash);

    if (!passwordMatches) {
      throw new UnauthorizedException("Invalid email or password");
    }

    await this.sessions.removeExpired(user.id);

    return this.startSession({
      avatarUrl: avatarUrlOf(user.id, user.avatar),
      displayName: user.displayName,
      email: user.email,
      id: user.id
    });
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const stored = await this.prisma.user.findUnique({
      include: { avatar: { select: { updatedAt: true } } },
      where: { id: payload.sub }
    });

    if (!stored) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    const user: AuthUser = {
      avatarUrl: avatarUrlOf(stored.id, stored.avatar),
      displayName: stored.displayName,
      email: stored.email,
      id: stored.id
    };

    if (!payload.sid) {
      return this.moveToSession(user, refreshToken, stored.refreshTokenHash);
    }

    const { issued, tokens } = await this.signTokens(user, payload.sid);
    await this.sessions.rotate(user.id, payload.sid, refreshToken, issued);

    return { ...tokens, user };
  }

  /** Signs out the calling device only. */
  async logout({ id, sessionId }: AuthenticatedUser) {
    if (sessionId) {
      await this.sessions.end(id, sessionId);
    } else {
      // An access token from before sessions: its refresh token is still the one stored on the user.
      await this.forgetLegacyToken(id);
    }

    return { success: true };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      select: this.userSelect(),
      where: { id: userId }
    });

    if (!user) {
      throw new UnauthorizedException("User not found");
    }

    return this.toAuthUser(user);
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    const user = await this.prisma.user.update({
      data: { displayName: dto.displayName, pushSharedEnabled: dto.pushSharedEnabled },
      select: this.userSelect(),
      where: { id: userId }
    });

    return this.toAuthUser(user);
  }

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.configService.getOrThrow<string>("JWT_ACCESS_SECRET")
      });
    } catch {
      throw new UnauthorizedException("Invalid or expired access token");
    }

    return {
      email: payload.email,
      id: payload.sub,
      sessionId: payload.sid
    };
  }

  /**
   * A refresh token from before sessions is checked against the value on the user once and becomes a session, so the
   * update signs nobody out.
   */
  private async moveToSession(user: AuthUser, refreshToken: string, legacyHash: string | null) {
    if (!legacyHash || !(await matchesRefreshToken(refreshToken, legacyHash))) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    // The session comes first: when storing it fails, the old token must still work.
    const response = await this.startSession(user);
    await this.forgetLegacyToken(user.id);

    return response;
  }

  private async forgetLegacyToken(userId: string) {
    await this.prisma.user.update({ data: { refreshTokenHash: null }, where: { id: userId } });
  }

  private async startSession(user: AuthUser) {
    const sessionId = randomUUID();
    const { issued, tokens } = await this.signTokens(user, sessionId);
    await this.sessions.start(user.id, sessionId, issued);

    return { ...tokens, user };
  }

  private async signTokens(user: AuthUser, sessionId: string) {
    const payload = { email: user.email, sid: sessionId, sub: user.id } satisfies JwtPayload;
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        expiresIn: this.configService.getOrThrow<JwtSignOptions["expiresIn"]>("JWT_ACCESS_EXPIRES_IN"),
        secret: this.configService.getOrThrow<string>("JWT_ACCESS_SECRET")
      }),
      this.jwtService.signAsync(payload, {
        expiresIn: this.configService.getOrThrow<JwtSignOptions["expiresIn"]>("JWT_REFRESH_EXPIRES_IN"),
        // Without it two tokens of the same second would be equal and the used one would stay valid.
        jwtid: randomUUID(),
        secret: this.configService.getOrThrow<string>("JWT_REFRESH_SECRET")
      })
    ]);
    const { exp } = this.jwtService.decode<{ exp: number }>(refreshToken);
    const issued: IssuedRefreshToken = { expiresAt: new Date(exp * 1000), token: refreshToken };

    return { issued, tokens: { accessToken, refreshToken } };
  }

  private async verifyRefreshToken(token: string) {
    try {
      return await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.configService.getOrThrow<string>("JWT_REFRESH_SECRET")
      });
    } catch {
      throw new UnauthorizedException("Invalid or expired refresh token");
    }
  }

  /** The user as the app gets it: the stored avatar row becomes the path of the picture. */
  private toAuthUser({ avatar, ...user }: Prisma.UserGetPayload<{ select: ReturnType<AuthService["userSelect"]> }>) {
    return { ...user, avatarUrl: avatarUrlOf(user.id, avatar) };
  }

  private userSelect() {
    return {
      avatar: { select: { updatedAt: true } },
      displayName: true,
      email: true,
      id: true,
      pushSharedEnabled: true
    } as const;
  }
}
