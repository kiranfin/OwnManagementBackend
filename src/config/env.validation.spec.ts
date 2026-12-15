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
      OWNER_EMAILS: [],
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

  it("normalizes owner emails to a lower case list", () => {
    expect(validateEnv({ ...base, OWNER_EMAILS: " Kiran@Example.com, ,lea@example.com" }).OWNER_EMAILS).toEqual([
      "kiran@example.com",
      "lea@example.com"
    ]);
  });

  it("strips the trailing slash of PUBLIC_BASE_URL and rejects a path", () => {
    expect(validateEnv({ ...base, PUBLIC_BASE_URL: "https://api.example.com/" }).PUBLIC_BASE_URL).toBe("https://api.example.com");
    expect(() => validateEnv({ ...base, PUBLIC_BASE_URL: "https://api.example.com/api" })).toThrow("PUBLIC_BASE_URL");
  });

  it("defaults APP_TIME_ZONE to Europe/Berlin and rejects an unknown zone", () => {
    expect(validateEnv(base).APP_TIME_ZONE).toBe("Europe/Berlin");
    expect(validateEnv({ ...base, APP_TIME_ZONE: "UTC" }).APP_TIME_ZONE).toBe("UTC");
    expect(() => validateEnv({ ...base, APP_TIME_ZONE: "Mars/Base" })).toThrow("APP_TIME_ZONE");
  });

  it("defaults API_PORT to the published port of docker-compose.prod.yml and rejects non integers", () => {
    expect(validateEnv(base).API_PORT).toBe(4002);
    expect(validateEnv({ ...base, API_PORT: "4100" }).API_PORT).toBe(4100);
    expect(() => validateEnv({ ...base, API_PORT: "1.5" })).toThrow("API_PORT");
  });
});
