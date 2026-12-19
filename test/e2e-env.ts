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
  // Finanzen: a throwaway key and made up product data. The bank and the Scalable CLI are replaced in the test itself.
  FINANCE_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  FINTS_PRODUCT_ID: "E2E-PRODUCT",
  FINTS_PRODUCT_VERSION: "1.0",
  JWT_ACCESS_SECRET: "e2e-access-secret",
  JWT_REFRESH_SECRET: "e2e-refresh-secret",
  NODE_ENV: "test",
  PUBLIC_BASE_URL: "https://om.e2e.test"
});
