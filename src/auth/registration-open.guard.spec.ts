import { ConfigService } from "@nestjs/config";
import { RegistrationOpenGuard } from "./registration-open.guard";

const guardWith = (allowed: boolean) => new RegistrationOpenGuard({ get: () => allowed } as unknown as ConfigService);

describe("RegistrationOpenGuard", () => {
  it("lets a registration through while it is switched on", () => {
    expect(guardWith(true).canActivate()).toBe(true);
  });

  it("refuses it while it is switched off", () => {
    expect(() => guardWith(false).canActivate()).toThrow("keine neuen Konten");
  });
});
