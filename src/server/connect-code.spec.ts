import { CONNECT_CODE_ALPHABET, connectCommand, formatConnectCode, generateConnectCode, hashConnectCode, isValidConnectCode, normalizeConnectCode } from "./connect-code";

describe("connect code", () => {
  it("generates eight signs from the readable alphabet", () => {
    for (let index = 0; index < 200; index += 1) {
      const code = generateConnectCode();

      expect(code).toHaveLength(8);
      expect([...code].every((sign) => CONNECT_CODE_ALPHABET.includes(sign))).toBe(true);
    }
  });

  it("normalizes what a person types", () => {
    expect(normalizeConnectCode(" 7kq4-mz2p ")).toBe("7KQ4MZ2P");
    expect(normalizeConnectCode("7KQ4 MZ2P")).toBe("7KQ4MZ2P");
  });

  it("accepts only the exact shape", () => {
    expect(isValidConnectCode("7KQ4MZ2P")).toBe(true);
    expect(isValidConnectCode("7KQ4MZ2")).toBe(false);
    expect(isValidConnectCode("7KQ4MZ2PA")).toBe(false);
    expect(isValidConnectCode("7KQ4MZ0P")).toBe(false);
    expect(isValidConnectCode("7KQ4MZ2;")).toBe(false);
  });

  it("shows the code with a dash and puts the plain code into the command", () => {
    expect(formatConnectCode("7KQ4MZ2P")).toBe("7KQ4-MZ2P");
    expect(connectCommand("https://om.example.com", "7KQ4MZ2P")).toBe("curl -fsSL https://om.example.com/api/agent/i/7KQ4MZ2P | sudo bash");
  });

  it("hashes the same code to the same value and different codes apart", () => {
    expect(hashConnectCode("7KQ4MZ2P")).toBe(hashConnectCode("7KQ4MZ2P"));
    expect(hashConnectCode("7KQ4MZ2P")).not.toBe(hashConnectCode("7KQ4MZ2Q"));
  });
});
