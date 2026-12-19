import { READ_COMMANDS, assertReadOnlyArgs, buildReadArgs } from "./read-commands";

describe("Scalable read commands", () => {
  it("builds the allowed commands", () => {
    expect(buildReadArgs("holdings")).toEqual(["broker", "holdings", "--json"]);
    expect(buildReadArgs("chart", { timeframe: "1y" })).toEqual(["broker", "chart", "--timeframe", "1y", "--json"]);
    expect(buildReadArgs("selectPortfolio", { portfolioId: "pf_123" })).toEqual(["broker", "context", "select", "--portfolio-id", "pf_123", "--json"]);
    expect(buildReadArgs("transactions", { cursor: "abc=" })).toEqual(["broker", "transactions", "--json", "--cursor", "abc="]);
    expect(buildReadArgs("login")).toEqual(["login", "--local-read-only"]);
    expect(buildReadArgs("quote", { isin: "IE00B3RBWM25" })).toEqual(["broker", "quote", "--isin", "IE00B3RBWM25", "--json"]);
  });

  it("only takes a real ISIN for a quote", () => {
    expect(() => buildReadArgs("quote", { isin: "--portfolio-id" })).toThrow();
    expect(() => buildReadArgs("quote", { isin: "ie00b3rbwm25" })).toThrow();
    expect(() => buildReadArgs("quote")).toThrow();
  });

  // Regression: `selectPortfolio` printed text without `--json`, so `runJson` failed with "did not answer with JSON" after the
  // person chose a depot. Every command that `runJson` parses must ask for JSON.
  it("asks for JSON in every command except the interactive login", () => {
    for (const [name, template] of Object.entries(READ_COMMANDS)) {
      if (name !== "login") expect(template.fixed).toContain("--json");
    }
  });

  // Regression: the real cursors look like "1777420800000|abc..." and, on a later page, "1777420800000|abc_def 20261204_2026-12-04". The
  // pipe and the space were not allowed and every sync failed.
  it("accepts the cursor formats of the CLI and still refuses flags in it", () => {
    expect(buildReadArgs("transactions", { cursor: "1777420800000|aXb9" })).toEqual(["broker", "transactions", "--json", "--cursor", "1777420800000|aXb9"]);
    expect(buildReadArgs("transactions", { cursor: "1777420800000|ab_cd 20261204_2026-12-04" }).at(-1)).toBe("1777420800000|ab_cd 20261204_2026-12-04");
    expect(() => buildReadArgs("transactions", { cursor: "-x|1" })).toThrow();
    expect(() => buildReadArgs("transactions", { cursor: "1;rm" })).toThrow();
  });

  it("leaves the cursor out of the first page", () => {
    expect(buildReadArgs("transactions")).toEqual(["broker", "transactions", "--json"]);
  });

  it("recognises every built list again", () => {
    expect(assertReadOnlyArgs(buildReadArgs("savingsPlans"))).toBe("savingsPlans");
    expect(assertReadOnlyArgs(buildReadArgs("transactions", { cursor: "x1" }))).toBe("transactions");
    expect(assertReadOnlyArgs(["whoami", "--json"])).toBe("whoami");
  });

  it.each([
    ["broker trade buy --isin US0378331005 --amount 500 --order-type market"],
    ["broker trade sell --isin US0378331005 --shares 2"],
    ["broker savings-plans add --isin US0378331005 --amount 100"],
    ["broker savings-plans remove --isin US0378331005"],
    ["broker savings-plans --json --confirm abc"],
    ["broker holdings --json && rm -rf /"],
    ["login"],
    ["logout"],
    ["broker portfolio-groups delete --group-id 1"],
    ["broker watchlist add --isin US0378331005"],
    ["broker price-alerts add --isin US0378331005 --price 1"],
    ["broker transactions --json --cursor"]
  ])("rejects %s", (line) => {
    expect(() => assertReadOnlyArgs(line.split(" "))).toThrow();
  });

  it("rejects parameters that could smuggle a flag or a path", () => {
    expect(() => buildReadArgs("selectPortfolio", { portfolioId: "--confirm" })).toThrow();
    expect(() => buildReadArgs("selectPortfolio", { portfolioId: "a b" })).toThrow();
    expect(() => buildReadArgs("chart", { timeframe: "5y" as never })).toThrow();
    expect(() => buildReadArgs("chart")).toThrow();
    expect(() => buildReadArgs("trade" as never)).toThrow();
  });
});
