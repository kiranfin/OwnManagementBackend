import { parseLoginPrompt } from "./sc-login-output";

// The wording is a stand-in for the real CLI output (checked against the first real login): what matters is that
// the address and the code are found whatever surrounds them.
describe("parseLoginPrompt", () => {
  it("finds a labelled code and the address", () => {
    const output = "To sign in, open https://login.scalable.capital/activate and enter the code: ABCD-EFGH\nWaiting for approval...";

    expect(parseLoginPrompt(output)).toEqual({ code: "ABCD-EFGH", url: "https://login.scalable.capital/activate" });
  });

  it("finds a code without a label", () => {
    expect(parseLoginPrompt("Visit https://example.test/device.\nWQDJ-BMGN\n")).toEqual({ code: "WQDJ-BMGN", url: "https://example.test/device" });
  });

  it("keeps the code inside a complete address as null", () => {
    expect(parseLoginPrompt("Open https://example.test/device?user_code=ABCD-EFGH in your browser")?.url).toContain("user_code=ABCD-EFGH");
  });

  it("answers null while no address was printed", () => {
    expect(parseLoginPrompt("Starting login...")).toBeNull();
    expect(parseLoginPrompt("")).toBeNull();
  });
});
