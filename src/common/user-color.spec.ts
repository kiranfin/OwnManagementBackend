import { userColorPattern } from "./user-color";

describe("userColorPattern", () => {
  const pattern = userColorPattern(["BLUE", "RED"]);

  it("takes the named colors and any hex color", () => {
    for (const value of ["BLUE", "RED", "#1a2B3c"]) expect(pattern.test(value)).toBe(true);
  });

  it("refuses everything else", () => {
    for (const value of ["blue", "PINK", "#FFF", "#12345G", "BLUE ", ""]) expect(pattern.test(value)).toBe(false);
  });
});
