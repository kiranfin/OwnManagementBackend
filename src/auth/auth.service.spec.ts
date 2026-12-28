import { UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { hash } from "bcryptjs";
import { AuthService } from "./auth.service";
import { hashRefreshToken } from "./refresh-token-hash";
import { SessionService } from "./session.service";

const SETTINGS: Record<string, string> = {
  JWT_ACCESS_EXPIRES_IN: "15m",
  JWT_ACCESS_SECRET: "access-secret",
  JWT_REFRESH_EXPIRES_IN: "30d",
  JWT_REFRESH_SECRET: "refresh-secret"
};

const PASSWORD = "secret-password";

type StoredUser = { displayName: string | null; email: string; id: string; passwordHash: string; refreshTokenHash: string | null };
type StoredSession = { expiresAt: Date; id: string; tokenHash: string; userId: string };
type SessionFilter = { expiresAt?: { lt: Date }; id?: string; tokenHash?: string; userId?: string };

/** The session table as far as the service uses it. */
function sessionTable() {
  const rows: StoredSession[] = [];
  const matches = (row: StoredSession, where: SessionFilter) =>
    (where.id === undefined || row.id === where.id) &&
    (where.userId === undefined || row.userId === where.userId) &&
    (where.tokenHash === undefined || row.tokenHash === where.tokenHash) &&
    (where.expiresAt === undefined || row.expiresAt < where.expiresAt.lt);

  const userSession = {
    create: jest.fn(({ data }: { data: StoredSession }) => Promise.resolve(rows.push({ ...data }))),
    deleteMany: jest.fn(({ where }: { where: SessionFilter }) => {
      const gone = rows.filter((row) => matches(row, where));
      gone.forEach((row) => rows.splice(rows.indexOf(row), 1));
      return Promise.resolve({ count: gone.length });
    }),
    findFirst: jest.fn(({ where }: { where: SessionFilter }) => {
      const row = rows.find((item) => matches(item, where));
      return Promise.resolve(row ? { ...row } : null);
    }),
    updateMany: jest.fn(({ data, where }: { data: Partial<StoredSession>; where: SessionFilter }) => {
      const found = rows.filter((row) => matches(row, where));
      found.forEach((row) => Object.assign(row, data));
      return Promise.resolve({ count: found.length });
    })
  };

  return { rows, userSession };
}

/** The service on top of an in-memory database, so rotation really replaces what the next refresh is checked against. */
async function setup() {
  const user: StoredUser = {
    displayName: null,
    email: "kiran@example.com",
    id: "u1",
    passwordHash: await hash(PASSWORD, 4),
    refreshTokenHash: null
  };
  const { rows, userSession } = sessionTable();
  const prisma = {
    user: {
      findUnique: jest.fn(() => Promise.resolve({ ...user })),
      update: jest.fn(({ data }: { data: Partial<StoredUser> }) => {
        Object.assign(user, data);
        return Promise.resolve({ ...user });
      })
    },
    userSession
  };
  const config = { getOrThrow: (key: string) => SETTINGS[key] } as unknown as ConfigService;
  const jwt = new JwtService();
  const service = new AuthService(config, jwt, prisma as never, new SessionService(prisma as never));
  const login = () => service.login({ email: user.email, password: PASSWORD });

  return { jwt, login, service, sessions: rows, user };
}

/** A refresh token as it was issued before sessions: without `sid`. */
function signLegacyToken(jwt: JwtService) {
  return jwt.signAsync({ email: "kiran@example.com", sub: "u1" }, { expiresIn: "30d", secret: SETTINGS.JWT_REFRESH_SECRET });
}

describe("AuthService sessions", () => {
  it("gives every login its own session with the hash and the expiry of its token", async () => {
    const { jwt, login, sessions } = await setup();

    const phone = await login();
    await login();

    const { exp, sid } = jwt.decode<{ exp: number; sid: string }>(phone.refreshToken);
    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toMatchObject({ expiresAt: new Date(exp * 1000), id: sid, tokenHash: hashRefreshToken(phone.refreshToken) });
  });

  it("refreshes two devices independently", async () => {
    const { login, service } = await setup();
    const phone = await login();
    const pc = await login();

    const phoneNext = await service.refresh(phone.refreshToken);
    const pcNext = await service.refresh(pc.refreshToken);

    await expect(service.refresh(phoneNext.refreshToken)).resolves.toMatchObject({ user: { id: "u1" } });
    await expect(service.refresh(pcNext.refreshToken)).resolves.toMatchObject({ user: { id: "u1" } });
  });

  it("refuses a used token, even one of the same second", async () => {
    const { login, service } = await setup();
    const { refreshToken } = await login();

    await service.refresh(refreshToken);

    await expect(service.refresh(refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("lets only one of two refreshes with the same token win", async () => {
    const { login, service } = await setup();
    const { refreshToken } = await login();

    const results = await Promise.allSettled([service.refresh(refreshToken), service.refresh(refreshToken)]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("signs out one device and leaves the other", async () => {
    const { login, service } = await setup();
    const phone = await login();
    const pc = await login();
    const { sessionId } = await service.verifyAccessToken(pc.accessToken);

    await service.logout({ email: "kiran@example.com", id: "u1", sessionId });

    await expect(service.refresh(pc.refreshToken)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.refresh(phone.refreshToken)).resolves.toMatchObject({ user: { id: "u1" } });
  });

  it("removes the expired sessions of the user on login", async () => {
    const { login, sessions } = await setup();
    sessions.push({ expiresAt: new Date(0), id: "old", tokenHash: "x", userId: "u1" });

    await login();

    expect(sessions.map((session) => session.id)).not.toContain("old");
  });
});

describe("AuthService tokens from before sessions", () => {
  it("moves the token into a session and refuses it afterwards", async () => {
    const { jwt, service, sessions, user } = await setup();
    const legacy = await signLegacyToken(jwt);
    user.refreshTokenHash = hashRefreshToken(legacy);

    const moved = await service.refresh(legacy);

    expect(user.refreshTokenHash).toBeNull();
    expect(sessions).toHaveLength(1);
    await expect(service.refresh(legacy)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.refresh(moved.refreshToken)).resolves.toMatchObject({ user: { id: "u1" } });
  });

  it("still takes a stored bcrypt value", async () => {
    const { jwt, service, user } = await setup();
    const legacy = await signLegacyToken(jwt);
    user.refreshTokenHash = await hash(legacy, 4);

    await expect(service.refresh(legacy)).resolves.toMatchObject({ refreshToken: expect.any(String) });
  });

  it("stays valid while another device signs in", async () => {
    const { jwt, login, service, user } = await setup();
    const legacy = await signLegacyToken(jwt);
    user.refreshTokenHash = hashRefreshToken(legacy);

    await login();

    await expect(service.refresh(legacy)).resolves.toMatchObject({ user: { id: "u1" } });
  });

  it("is refused when it is not the stored one", async () => {
    const { jwt, service, user } = await setup();
    user.refreshTokenHash = "0".repeat(64);

    await expect(service.refresh(await signLegacyToken(jwt))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("is forgotten when its old access token signs out", async () => {
    const { jwt, service, user } = await setup();
    const legacy = await signLegacyToken(jwt);
    user.refreshTokenHash = hashRefreshToken(legacy);

    await service.logout({ email: "kiran@example.com", id: "u1" });

    await expect(service.refresh(legacy)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
