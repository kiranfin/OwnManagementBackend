/**
 * Environment for the e2e tests. They write real rows, so they run against their own database and never
 * the development one. CI and local runs can point elsewhere with E2E_DATABASE_URL.
 */
const DEFAULT_E2E_DATABASE_URL = "postgresql://own_management:own_management@localhost:5433/own_management_e2e?schema=public";

export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? DEFAULT_E2E_DATABASE_URL;

if (!new URL(E2E_DATABASE_URL).pathname.includes("e2e")) {
  throw new Error("E2E_DATABASE_URL must name a database containing 'e2e', so test data never ends up in a real database");
}

Object.assign(process.env, {
  DATABASE_URL: E2E_DATABASE_URL,
  DOCKER_HOST: "",
  HETZNER_API_TOKEN: "",
  JWT_ACCESS_SECRET: "e2e-access-secret",
  JWT_REFRESH_SECRET: "e2e-refresh-secret",
  NODE_ENV: "test",
  OWNER_EMAILS: "owner@e2e.test",
  PUBLIC_BASE_URL: ""
});
