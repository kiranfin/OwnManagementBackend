import {
  buildInviteLink,
  generateInviteCode,
  hashInviteCode,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  isValidInviteCode,
  normalizeInviteCode
} from "./household-code";

describe("invite codes", () => {
  it("generates codes of the right length from the allowed alphabet only", () => {
    for (let index = 0; index < 200; index += 1) {
      const code = generateInviteCode();

      expect(code).toHaveLength(INVITE_CODE_LENGTH);
      expect([...code].every((char) => INVITE_CODE_ALPHABET.includes(char))).toBe(true);
    }
  });

  it("leaves out characters that look alike", () => {
    expect(INVITE_CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it("normalizes case and whitespace", () => {
    expect(normalizeInviteCode(" ab c 234 ")).toBe("ABC234");
  });

  it("gives the same hash for the typed and the linked code", () => {
    expect(hashInviteCode(normalizeInviteCode("abc234"))).toBe(hashInviteCode("ABC234"));
    expect(hashInviteCode("ABC234")).not.toContain("ABC234");
  });

  it("validates the format", () => {
    expect(isValidInviteCode("ABC234")).toBe(true);
    expect(isValidInviteCode("ABC23")).toBe(false);
    expect(isValidInviteCode("ABC230")).toBe(false);
    expect(isValidInviteCode("ABCDEFG")).toBe(false);
  });

  it("builds the deep link", () => {
    expect(buildInviteLink("ABC234")).toBe("ownmanagement://haushalt/beitreten/ABC234");
  });
});
