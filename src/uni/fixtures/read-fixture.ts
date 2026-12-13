import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Test helper: the anonymized feed exports next to it, `campus.sample.ics` and `ilias.sample.ics`. */
export function readFixture(name: "campus.sample.ics" | "ilias.sample.ics"): string {
  return readFileSync(join(__dirname, name), "utf8");
}
