import { avatarUrlOf, displayNameOf, toPersonRef } from "./person";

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
    expect(toPersonRef({ avatar: null, displayName: null, email: "lea@example.com", id: "u1" })).toEqual({ avatarUrl: null, displayName: "lea", id: "u1" });
  });

  it("adds the versioned path of the profile picture", () => {
    const updatedAt = new Date("2030-01-01T00:00:00Z");

    expect(toPersonRef({ avatar: { updatedAt }, displayName: "Lea", email: "lea@example.com", id: "u1" })?.avatarUrl).toBe(`/users/u1/avatar?v=${updatedAt.getTime()}`);
  });

  it("keeps null for nobody", () => {
    expect(toPersonRef(null)).toBeNull();
  });
});

describe("avatarUrlOf", () => {
  it("is null without a picture", () => {
    expect(avatarUrlOf("u1", null)).toBeNull();
    expect(avatarUrlOf("u1", undefined)).toBeNull();
  });
});
