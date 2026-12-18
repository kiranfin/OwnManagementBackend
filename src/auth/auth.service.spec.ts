import { UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { hash } from "bcryptjs";
import { AuthService } from "./auth.service";

const SETTINGS: Record<string, string> = {
  JWT_ACCESS_EXPIRES_IN: "15m",
  JWT_ACCESS_SECRET: "access-secret",
  JWT_REFRESH_EXPIRES_IN: "30d",
  JWT_REFRESH_SECRET: "refresh-secret"
};

type StoredUser = { displayName: string | null; email: string; id: string; refreshTokenHash: string | null };

/** The service on top of an in-memory user, so rotation really replaces what the next refresh is checked against. */
function setup() {
  const user: StoredUser = { displayName: null, email: "kiran@example.com", id: "u1", refreshTokenHash: null };
  const prisma = {
    user: {
      findUnique: jest.fn(() => Promise.resolve({ ...user })),
      update: jest.fn(({ data }: { data: Partial<StoredUser> }) => {
        Object.assign(user, data);
        return Promise.resolve({ ...user });
      })
    }
  };
  const config = { getOrThrow: (key: string) => SETTINGS[key] } as unknown as ConfigService;
  const jwt = new JwtService();
  const service = new AuthService(config, jwt, prisma as never);
  return { jwt, service, user };
}

const SECOND_MS = 1000;

/** A clock the test moves by hand: tokens of one user only differ when their `iat` (whole seconds) differs. */
function useClock() {
  let now = Date.now();
  jest.spyOn(Date, "now").mockImplementation(() => now);
  return () => {
    now += 2 * SECOND_MS;
  };
}

function signRefreshToken(jwt: JwtService) {
  return jwt.signAsync({ email: "kiran@example.com", sub: "u1" }, { expiresIn: "30d", secret: SETTINGS.JWT_REFRESH_SECRET });
}

describe("AuthService refresh tokens", () => {
  afterEach(() => jest.restoreAllMocks());

  it("stores a sha256 digest, not a bcrypt hash", async () => {
    const { jwt, service, user } = setup();
    const token = await signRefreshToken(jwt);
    user.refreshTokenHash = await hash(token, 4);

    await service.refresh(token);

    expect(user.refreshTokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects the previous token after a rotation (regression: bcrypt compared only the first 72 bytes)", async () => {
    const tick = useClock();
    const { jwt, service, user } = setup();
    const first = await signRefreshToken(jwt);
    user.refreshTokenHash = await hash(first, 4);

    tick();
    const second = await service.refresh(first);
    tick();
    const third = await service.refresh(second.refreshToken);

    await expect(service.refresh(first)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.refresh(second.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.refresh(third.refreshToken)).resolves.toMatchObject({ user: { id: "u1" } });
  });

  it("lets a legacy bcrypt value refresh once, with the token it was made from", async () => {
    const { jwt, service, user } = setup();
    const token = await signRefreshToken(jwt);
    user.refreshTokenHash = await hash(token, 4);

    await expect(service.refresh(token)).resolves.toMatchObject({ refreshToken: expect.any(String) });
  });

  it("rejects a token that was never issued for the stored value", async () => {
    const { jwt, service, user } = setup();
    user.refreshTokenHash = "0".repeat(64);

    await expect(service.refresh(await signRefreshToken(jwt))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rejects a refresh after logout", async () => {
    const { jwt, service } = setup();

    await expect(service.refresh(await signRefreshToken(jwt))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
