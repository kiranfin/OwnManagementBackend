type EnvInput = Record<string, string | undefined>;

export type AppEnv = {
  DATABASE_URL: string;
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

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("PORT must be a positive integer");
  }

  return {
    DATABASE_URL: config.DATABASE_URL,
    NODE_ENV: nodeEnv as AppEnv["NODE_ENV"],
    PORT: port
  };
}
