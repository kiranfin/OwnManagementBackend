import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const FINANCE_DIR = __dirname;
const FINTS_WRAPPER = ["fints", "readonly-fints.ts"].join(sep);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);

    if (statSync(path).isDirectory()) return name === "fixtures" ? [] : sourceFiles(path);

    return name.endsWith(".ts") && !name.endsWith(".spec.ts") ? [path] : [];
  });
}

const files = sourceFiles(FINANCE_DIR).map((path) => ({ path: relative(FINANCE_DIR, path), text: readFileSync(path, "utf8") }));

/**
 * The module must stay read only. These scans are a safety net on top of the command allowlist: nobody should be
 * able to add a transfer, a trade or a savings plan change by accident.
 */
describe("Finanzen stays read only", () => {
  it("finds the source files", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("imports lib-fints only in the read only wrapper", () => {
    const importers = files.filter((file) => /from\s+["']lib-fints["']|import\(\s*["']lib-fints["']|["']lib-fints["']/.test(file.text)).map((file) => file.path);

    expect(importers).toEqual([FINTS_WRAPPER]);
  });

  it("never mentions a write segment of lib-fints", () => {
    const writes = /\b(HKCCS|HKCUM|HKCSE|HKTAN\b.*send|sendTransfer|initiateTransfer|submitOrder|createTransfer)\b/i;

    expect(files.filter((file) => writes.test(file.text)).map((file) => file.path)).toEqual([]);
  });

  it("never builds an sc command that trades, transfers or changes a savings plan", () => {
    const writes = /["'`](trade|buy|sell|order|transfer|withdraw|deposit|add|remove|create|update|delete|cancel|pause|resume)["'`]/i;
    const scFiles = files.filter((file) => file.path.startsWith(`scalable${sep}`) && file.path !== join("scalable", "sc-errors.ts"));

    expect(scFiles.filter((file) => writes.test(file.text)).map((file) => file.path)).toEqual([]);
  });

  it("has no route besides GET reads, connect, sync and delete of its own connections", () => {
    const controller = readFileSync(join(FINANCE_DIR, "finance.controller.ts"), "utf8");
    const routes = [...controller.matchAll(/@(Get|Post|Put|Patch|Delete)\("([^"]*)"\)/g)].map((match) => `${match[1]} ${match[2]}`);

    expect(routes.sort()).toEqual(
      [
        "Delete connections/:id",
        "Get accounts/:id",
        "Get accounts/:id/transactions",
        "Get connections",
        "Get depot",
        "Get fints/pending/:id",
        "Get holdings/:id",
        "Get overview",
        "Get scalable/login/:id",
        "Get transactions/:id",
        "Post connections/:id/sync",
        "Post fints/connect",
        "Post scalable/login",
        "Put connections/:id/accounts",
        "Put connections/:id/portfolio"
      ].sort()
    );
  });
});
