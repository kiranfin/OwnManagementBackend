import { displayNameOf, toPersonRef } from "./person";

describe("displayNameOf", () => {
  it("uses the trimmed display name", () => {
    expect(displayNameOf({ displayName: "  Lea ", email: "lea@example.com" })).toBe("Lea");
  });

  it("falls back to the part of the email before the @", () => {
    expect(displayNameOf({ displayName: null, email: "kiran@example.com" })).toBe("kiran");
    expect(displayNameOf({ displayName: "   ", email: "kiran@example.com" })).toBe("kiran");
  });
});

describe("toPersonRef", () => {
  it("drops the email from the public shape", () => {
    expect(toPersonRef({ displayName: null, email: "lea@example.com", id: "u1" })).toEqual({ displayName: "lea", id: "u1" });
  });

  it("keeps null for nobody", () => {
    expect(toPersonRef(null)).toBeNull();
  });
});
