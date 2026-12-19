import { UnauthorizedException } from "@nestjs/common";
import { hash } from "bcryptjs";
import { PasswordCheckService } from "./password-check.service";

async function serviceFor(password: string | null) {
  const passwordHash = password === null ? null : await hash(password, 4);
  const findUnique = jest.fn().mockResolvedValue(passwordHash === null ? null : { passwordHash });

  return new PasswordCheckService({ user: { findUnique } } as never);
}

describe("PasswordCheckService", () => {
  it("accepts the right password", async () => {
    const service = await serviceFor("correct horse");

    await expect(service.verify("u1", "correct horse")).resolves.toBeUndefined();
  });

  it("answers 401 for a wrong password and for an unknown user", async () => {
    await expect((await serviceFor("correct horse")).verify("u1", "nope")).rejects.toBeInstanceOf(UnauthorizedException);
    await expect((await serviceFor(null)).verify("u1", "nope")).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("answers 429 after five wrong tries, but not for another user", async () => {
    const service = await serviceFor("correct horse");

    for (let i = 0; i < 5; i += 1) await expect(service.verify("u1", "nope")).rejects.toBeInstanceOf(UnauthorizedException);

    await expect(service.verify("u1", "correct horse")).rejects.toMatchObject({ status: 429 });
    await expect(service.verify("u2", "correct horse")).resolves.toBeUndefined();
  });
});
