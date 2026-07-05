type EnvInput = Record<string, string | undefined>;

export type AppEnv = {
  DATABASE_URL: string;
  JWT_ACCESS_EXPIRES_IN: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_EXPIRES_IN: string;
  JWT_REFRESH_SECRET: string;
  NODE_ENV: "development" | "test" | "production";
  PORT: number;
};

export function validateEnv(config: EnvInput): AppEnv {
  const nodeEnv = config.NODE_ENV ?? "development";
  const port = Number(config.PORT ?? 3000);

  if (!["development", "test", "production"].includes(nodeEnv)) {
    throw new Error("NODE_ENV must be development, test, or production");
  }

  if (!config.DATABASE_URL) {
    throw new Error("DATABASE_URL is required");
  }

  if (!config.JWT_ACCESS_SECRET) {
    throw new Error("JWT_ACCESS_SECRET is required");
  }

  if (!config.JWT_REFRESH_SECRET) {
    throw new Error("JWT_REFRESH_SECRET is required");
  }

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("PORT must be a positive integer");
  }

  return {
    DATABASE_URL: config.DATABASE_URL,
    JWT_ACCESS_EXPIRES_IN: config.JWT_ACCESS_EXPIRES_IN ?? "15m",
    JWT_ACCESS_SECRET: config.JWT_ACCESS_SECRET,
    JWT_REFRESH_EXPIRES_IN: config.JWT_REFRESH_EXPIRES_IN ?? "7d",
    JWT_REFRESH_SECRET: config.JWT_REFRESH_SECRET,
    NODE_ENV: nodeEnv as AppEnv["NODE_ENV"],
    PORT: port
  };
}
