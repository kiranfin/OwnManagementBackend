import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Environment for the e2e tests. They write real rows, so they run against their own database and never
 * the development one. CI and local runs can point elsewhere with E2E_DATABASE_URL.
 */
const DEFAULT_E2E_DATABASE_URL = "postgresql://own_management:own_management@localhost:5433/own_management_e2e?schema=public";

export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? DEFAULT_E2E_DATABASE_URL;

if (!new URL(E2E_DATABASE_URL).pathname.includes("e2e")) {
  throw new Error("E2E_DATABASE_URL must name a database containing 'e2e', so test data never ends up in a real database");
}

export const E2E_RELEASE_TOKEN = "e2e-release-token-of-at-least-32-characters";
/** Where the desktop test uploads installers. */
export const E2E_RELEASE_DIR = join(tmpdir(), "om-e2e-desktop-releases");

/** The fake KiranfinStudy server of the lectures test listens here. */
export const E2E_STUDY_PORT = 4791;

Object.assign(process.env, {
  // The tests register their own users.
  ALLOW_REGISTRATION: "true",
  // Empty values win over a developer's `.env`, so the tests never call a real CoC or Tischtennis backend.
  COC_API_URL: "",
  COC_APP_KEY: "",
  DATABASE_URL: E2E_DATABASE_URL,
  DESKTOP_RELEASE_DIR: E2E_RELEASE_DIR,
  DESKTOP_RELEASE_TOKEN: E2E_RELEASE_TOKEN,
  JWT_ACCESS_SECRET: "e2e-access-secret",
  JWT_REFRESH_SECRET: "e2e-refresh-secret",
  NODE_ENV: "test",
  PUBLIC_BASE_URL: "https://om.e2e.test",
  STUDY_ALLOWED_HOSTS: `127.0.0.1:${E2E_STUDY_PORT}`,
  TT_API_URL: ""
});
