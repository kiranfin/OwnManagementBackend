import { Injectable, Logger, OnModuleInit, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { AppEnv } from "../config/env.validation";
import { FINANCE_ENCRYPTION_KEY_BYTES } from "./finance.constants";

const IV_BYTES = 12;
const TAG_BYTES = 16;
const ALGORITHM = "aes-256-gcm";

/** What a bank login looks like before it is encrypted. */
export type FinanceSecret = { loginName: string; pin: string };

/** Encrypts to base64 of `iv | tag | ciphertext` with a fresh random IV. */
export function encryptJson(key: Buffer, value: unknown): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);

  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

/** Throws when the key is wrong or the text was changed, GCM checks both. */
export function decryptJson(key: Buffer, encoded: string): unknown {
  const raw = Buffer.from(encoded, "base64");
  const decipher = createDecipheriv(ALGORITHM, key, raw.subarray(0, IV_BYTES));

  decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));

  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8")) as unknown;
}

/** Holds the key of the finance module. Secrets are only ever returned to code in this module, never in a response or a log. */
@Injectable()
export class FinanceCrypto implements OnModuleInit {
  private readonly logger = new Logger(FinanceCrypto.name);

  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  /** Checks the key once at start, so a wrong key shows up in the log and not on the first sync. */
  onModuleInit() {
    const key = this.optionalKey();

    if (!key) {
      this.logger.log("FINANCE_ENCRYPTION_KEY is not set, bank connections stay unavailable");
      return;
    }

    const probe = encryptJson(key, { check: true });

    if ((decryptJson(key, probe) as { check?: boolean }).check !== true) throw new Error("FINANCE_ENCRYPTION_KEY does not round trip");
  }

  isConfigured(): boolean {
    return this.optionalKey() !== null;
  }

  encryptSecret(secret: FinanceSecret): string {
    return encryptJson(this.requireKey(), secret);
  }

  decryptSecret(cipher: string): FinanceSecret {
    const value = decryptJson(this.requireKey(), cipher) as Partial<FinanceSecret>;

    if (typeof value.loginName !== "string" || typeof value.pin !== "string") throw new Error("Stored finance secret is malformed");

    return { loginName: value.loginName, pin: value.pin };
  }

  private optionalKey(): Buffer | null {
    const encoded = this.config.get("FINANCE_ENCRYPTION_KEY", { infer: true });

    return encoded ? Buffer.from(encoded, "base64") : null;
  }

  private requireKey(): Buffer {
    const key = this.optionalKey();

    if (!key || key.length !== FINANCE_ENCRYPTION_KEY_BYTES) {
      throw new ServiceUnavailableException("Finanzen ist auf dem Server noch nicht eingerichtet (FINANCE_ENCRYPTION_KEY fehlt)");
    }

    return key;
  }
}
