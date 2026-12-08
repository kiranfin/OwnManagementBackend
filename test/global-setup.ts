import { execSync } from "node:child_process";
import "./e2e-env";

/**
 * Brings the e2e database to the latest migration once per run. Nothing is wiped: every test registers
 * its own users with unique emails, so data from earlier runs never gets in the way.
 */
export default function globalSetup() {
  execSync("npx prisma migrate deploy", { env: process.env, stdio: ["ignore", "ignore", "inherit"] });
}
