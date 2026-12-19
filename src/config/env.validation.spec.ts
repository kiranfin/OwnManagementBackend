import { validateEnv } from "./env.validation";

const base = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  JWT_ACCESS_SECRET: "access",
  JWT_REFRESH_SECRET: "refresh"
};

describe("validateEnv", () => {
  it("fills defaults for optional values", () => {
    expect(validateEnv(base)).toMatchObject({
      JWT_ACCESS_EXPIRES_IN: "15m",
      JWT_REFRESH_EXPIRES_IN: "7d",
      NODE_ENV: "development",
      PORT: 3000,
      PUBLIC_BASE_URL: undefined
    });
  });

  it.each(["DATABASE_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"])("requires %s", (key) => {
    expect(() => validateEnv({ ...base, [key]: undefined })).toThrow(`${key} is required`);
  });

  it("rejects an unknown NODE_ENV and a broken PORT", () => {
    expect(() => validateEnv({ ...base, NODE_ENV: "staging" })).toThrow("NODE_ENV");
    expect(() => validateEnv({ ...base, PORT: "-1" })).toThrow("PORT");
    expect(() => validateEnv({ ...base, PORT: "abc" })).toThrow("PORT");
  });

  it("strips the trailing slash of PUBLIC_BASE_URL and keeps a prefix the reverse proxy serves the backend under", () => {
    expect(validateEnv({ ...base, PUBLIC_BASE_URL: "https://api.example.com/" }).PUBLIC_BASE_URL).toBe("https://api.example.com");
    expect(validateEnv({ ...base, PUBLIC_BASE_URL: "https://example.com/ownmanagement/" }).PUBLIC_BASE_URL).toBe("https://example.com/ownmanagement");
  });

  it("rejects a PUBLIC_BASE_URL with a query, a fragment or no host", () => {
    expect(() => validateEnv({ ...base, PUBLIC_BASE_URL: "https://example.com?x=1" })).toThrow("PUBLIC_BASE_URL");
    expect(() => validateEnv({ ...base, PUBLIC_BASE_URL: "https://example.com/app#top" })).toThrow("PUBLIC_BASE_URL");
    expect(() => validateEnv({ ...base, PUBLIC_BASE_URL: "example.com" })).toThrow("PUBLIC_BASE_URL");
  });

  it("defaults APP_TIME_ZONE to Europe/Berlin and rejects an unknown zone", () => {
    expect(validateEnv(base).APP_TIME_ZONE).toBe("Europe/Berlin");
    expect(validateEnv({ ...base, APP_TIME_ZONE: "UTC" }).APP_TIME_ZONE).toBe("UTC");
    expect(() => validateEnv({ ...base, APP_TIME_ZONE: "Mars/Base" })).toThrow("APP_TIME_ZONE");
  });

  it("leaves the Finanzen settings optional and fills the Scalable defaults", () => {
    expect(validateEnv(base)).toMatchObject({ FINANCE_ENCRYPTION_KEY: undefined, FINTS_PRODUCT_ID: undefined, SC_BINARY: "sc", SC_DATA_DIR: "/data/scalable" });
  });

  it("accepts a 32 byte FINANCE_ENCRYPTION_KEY and rejects any other length", () => {
    const key = Buffer.alloc(32, 1).toString("base64");

    expect(validateEnv({ ...base, FINANCE_ENCRYPTION_KEY: key }).FINANCE_ENCRYPTION_KEY).toBe(key);
    expect(() => validateEnv({ ...base, FINANCE_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") })).toThrow("FINANCE_ENCRYPTION_KEY");
  });
});
