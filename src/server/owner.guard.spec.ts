import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { isOwner, OwnerGuard } from "./owner.guard";

const config = { get: () => ["kiran@example.com"] } as unknown as ConfigService;

function contextFor(user?: { email: string; id: string }) {
  return { switchToHttp: () => ({ getRequest: () => ({ user }) }) } as unknown as ExecutionContext;
}

describe("isOwner", () => {
  it("compares emails case insensitive", () => {
    expect(isOwner(config, { email: "Kiran@Example.com", id: "u1" })).toBe(true);
    expect(isOwner(config, { email: "lea@example.com", id: "u2" })).toBe(false);
    expect(isOwner(config, undefined)).toBe(false);
  });
});

describe("OwnerGuard", () => {
  const guard = new OwnerGuard(config);

  it("lets the owner through", () => {
    expect(guard.canActivate(contextFor({ email: "kiran@example.com", id: "u1" }))).toBe(true);
  });

  it("blocks everyone else", () => {
    expect(() => guard.canActivate(contextFor({ email: "lea@example.com", id: "u2" }))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(contextFor())).toThrow(ForbiddenException);
  });
});
