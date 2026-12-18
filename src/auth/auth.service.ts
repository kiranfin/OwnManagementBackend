import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService, JwtSignOptions } from "@nestjs/jwt";
import { compare, hash } from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import { LoginDto } from "./dto/login.dto";
import { RegisterDto } from "./dto/register.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { hashRefreshToken, matchesRefreshToken } from "./refresh-token-hash";
import { AuthenticatedUser } from "./types/authenticated-user.type";
import { JwtPayload } from "./types/jwt-payload.type";

type AuthUser = {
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

    return this.createAuthResponse(user);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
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
      displayName: user.displayName,
      email: user.email,
      id: user.id
    });
  }

  async refresh(refreshToken: string) {
    const payload = await this.verifyRefreshToken(refreshToken);
    const user = await this.prisma.user.findUnique({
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

    return user;
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      data: { displayName: dto.displayName, pushSharedEnabled: dto.pushSharedEnabled },
      select: this.userSelect(),
      where: { id: userId }
    });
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

  private userSelect() {
    return {
      displayName: true,
      email: true,
      id: true,
      pushSharedEnabled: true
    } as const;
  }
}
