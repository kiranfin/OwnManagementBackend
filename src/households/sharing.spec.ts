import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { resolveHouseholdId } from "./sharing";

const base = {
  actorHouseholdId: "h1",
  actorId: "kiran",
  creatorId: "kiran",
  currentHouseholdId: null as string | null,
  shared: undefined as boolean | undefined
};

describe("resolveHouseholdId", () => {
  it("keeps the current state when shared is not part of the request", () => {
    expect(resolveHouseholdId({ ...base, currentHouseholdId: "h1" })).toBe("h1");
    expect(resolveHouseholdId(base)).toBeNull();
  });

  it("shares with the household of the user", () => {
    expect(resolveHouseholdId({ ...base, shared: true })).toBe("h1");
  });

  it("needs a household to share", () => {
    expect(() => resolveHouseholdId({ ...base, actorHouseholdId: null, shared: true })).toThrow(BadRequestException);
  });

  it("lets the creator make a shared entry private", () => {
    expect(resolveHouseholdId({ ...base, currentHouseholdId: "h1", shared: false })).toBeNull();
  });

  it("does not let the other person make it private", () => {
    expect(() =>
      resolveHouseholdId({ ...base, actorId: "lea", currentHouseholdId: "h1", shared: false })
    ).toThrow(ForbiddenException);
  });
});
