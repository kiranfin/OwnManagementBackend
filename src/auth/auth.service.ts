import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, JwtSignOptions } from "@nestjs/jwt";
import { Prisma } from "@prisma/client";
import { compare, hash } from "bcryptjs";
import { avatarUrlOf } from "../common/person";
import { PrismaService } from "../prisma/prisma.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { hashRefreshToken, matchesRefreshToken } from "./refresh-token-hash";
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
    private readonly prisma: PrismaService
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

    return this.createAuthResponse(this.toAuthUser(user));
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

    return this.createAuthResponse({
      avatarUrl: avatarUrlOf(user.id, user.avatar),
      displayName: user.displayName,
      email: user.email,
      id: user.id
    });
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const user = await this.prisma.user.findUnique({
      include: { avatar: { select: { updatedAt: true } } },
      where: { id: payload.sub }
    });

    if (!user?.refreshTokenHash) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    const tokenMatches = await matchesRefreshToken(refreshToken, user.refreshTokenHash);

    if (!tokenMatches) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    return this.createAuthResponse({
      avatarUrl: avatarUrlOf(user.id, user.avatar),
      displayName: user.displayName,
      email: user.email,
      id: user.id
    });
  }

  async logout(userId: string) {
    await this.prisma.user.update({
      data: { refreshTokenHash: null },
      where: { id: userId }
    });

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
      id: payload.sub
    };
  }

  private async createAuthResponse(user: AuthUser) {
    const [accessToken, refreshToken] = await Promise.all([
      this.signAccessToken(user),
      this.signRefreshToken(user)
    ]);

    await this.prisma.user.update({
      data: { refreshTokenHash: hashRefreshToken(refreshToken) },
      where: { id: user.id }
    });

    return {
      accessToken,
      refreshToken,
      user
    };
  }

  private signAccessToken(user: AuthUser) {
    return this.jwtService.signAsync(
      { email: user.email, sub: user.id } satisfies JwtPayload,
      {
        expiresIn: this.configService.getOrThrow<JwtSignOptions["expiresIn"]>("JWT_ACCESS_EXPIRES_IN"),
        secret: this.configService.getOrThrow<string>("JWT_ACCESS_SECRET")
      }
    );
  }

  private signRefreshToken(user: AuthUser) {
    return this.jwtService.signAsync(
      { email: user.email, sub: user.id } satisfies JwtPayload,
      {
        expiresIn: this.configService.getOrThrow<JwtSignOptions["expiresIn"]>("JWT_REFRESH_EXPIRES_IN"),
        secret: this.configService.getOrThrow<string>("JWT_REFRESH_SECRET")
      }
    );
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
