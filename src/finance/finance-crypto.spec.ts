import { randomBytes } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import { ServiceUnavailableException } from "@nestjs/common";
import { AppEnv } from "../config/env.validation";
import { FinanceCrypto, decryptJson, encryptJson } from "./finance-crypto";

const config = (key: string | undefined) => ({ get: () => key }) as unknown as ConfigService<AppEnv, true>;

describe("finance crypto", () => {
  const key = randomBytes(32);

  it("round trips a value", () => {
    expect(decryptJson(key, encryptJson(key, { loginName: "anna", pin: "12345" }))).toEqual({ loginName: "anna", pin: "12345" });
  });

  it("uses a new IV every time", () => {
    expect(encryptJson(key, "same")).not.toBe(encryptJson(key, "same"));
  });

  it("does not contain the plain text", () => {
    expect(Buffer.from(encryptJson(key, { pin: "424242" }), "base64").toString("utf8")).not.toContain("424242");
  });

  it("refuses the wrong key and a changed text", () => {
    const cipher = encryptJson(key, { pin: "1" });
    const changed = Buffer.from(cipher, "base64");

    changed[changed.length - 1] ^= 1;

    expect(() => decryptJson(randomBytes(32), cipher)).toThrow();
    expect(() => decryptJson(key, changed.toString("base64"))).toThrow();
  });

  it("encrypts and decrypts the secret through the service", () => {
    const crypto = new FinanceCrypto(config(key.toString("base64")));

    expect(() => crypto.onModuleInit()).not.toThrow();
    expect(crypto.decryptSecret(crypto.encryptSecret({ loginName: "anna", pin: "9876" }))).toEqual({ loginName: "anna", pin: "9876" });
  });

  it("answers 503 and does not block the start without a key", () => {
    const crypto = new FinanceCrypto(config(undefined));

    expect(() => crypto.onModuleInit()).not.toThrow();
    expect(crypto.isConfigured()).toBe(false);
    expect(() => crypto.encryptSecret({ loginName: "a", pin: "b" })).toThrow(ServiceUnavailableException);
  });
});
