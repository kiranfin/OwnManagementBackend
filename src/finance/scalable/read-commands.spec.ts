import { assertReadOnlyArgs, buildReadArgs } from "./read-commands";

describe("Scalable read commands", () => {
  it("builds the allowed commands", () => {
    expect(buildReadArgs("holdings")).toEqual(["broker", "holdings", "--json"]);
    expect(buildReadArgs("chart", { timeframe: "1y" })).toEqual(["broker", "chart", "--timeframe", "1y", "--json"]);
    expect(buildReadArgs("selectPortfolio", { portfolioId: "pf_123" })).toEqual(["broker", "context", "select", "--portfolio-id", "pf_123"]);
    expect(buildReadArgs("transactions", { cursor: "abc=" })).toEqual(["broker", "transactions", "--json", "--cursor", "abc="]);
    expect(buildReadArgs("login")).toEqual(["login", "--local-read-only"]);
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
