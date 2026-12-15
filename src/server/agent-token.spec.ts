import { bearerToken, generateAgentToken, hashAgentToken } from "./agent-token";

describe("agent tokens", () => {
  it("creates long, url safe and different tokens", () => {
    const first = generateAgentToken();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateAgentToken()).not.toBe(first);
  });

  it("hashes to a stable sha256 hex that does not contain the token", () => {
    const token = generateAgentToken();
    const hash = hashAgentToken(token);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashAgentToken(token)).toBe(hash);
    expect(hash).not.toContain(token);
  });

  it("reads the bearer header", () => {
    expect(bearerToken("Bearer abc")).toBe("abc");
    expect(bearerToken("bearer abc")).toBe("abc");
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken("Bearer")).toBeNull();
    expect(bearerToken(undefined)).toBeNull();
  });
});
