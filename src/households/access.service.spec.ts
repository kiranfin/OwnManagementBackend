import { BadRequestException } from "@nestjs/common";
import { AccessService, visibleListsWhere, visibleTasksWhere } from "./access.service";
import { PrismaService } from "../prisma/prisma.service";

describe("visible where builders", () => {
  it("only sees private entries without a household", () => {
    expect(visibleTasksWhere("u1", null)).toEqual({ OR: [{ householdId: null, userId: "u1" }] });
    expect(visibleListsWhere("u1", null)).toEqual({ OR: [{ householdId: null, userId: "u1" }] });
  });

  it("also sees entries shared with the household", () => {
    expect(visibleTasksWhere("u1", "h1")).toEqual({ OR: [{ householdId: null, userId: "u1" }, { householdId: "h1" }] });
    expect(visibleListsWhere("u1", "h1")).toEqual({ OR: [{ householdId: null, userId: "u1" }, { householdId: "h1" }] });
  });
});

describe("AccessService", () => {
  const findUnique = jest.fn();
  const findFirst = jest.fn();
  const service = new AccessService({ householdMember: { findFirst, findUnique } } as unknown as PrismaService);

  beforeEach(() => jest.resetAllMocks());

  it("returns the household id of a member and null for everyone else", async () => {
    findUnique.mockResolvedValueOnce({ householdId: "h1" }).mockResolvedValueOnce(null);

    await expect(service.householdIdOf("u1")).resolves.toBe("h1");
    await expect(service.householdIdOf("u2")).resolves.toBeNull();
  });

  it("rejects an assignee outside the household", async () => {
    findFirst.mockResolvedValueOnce(null);

    await expect(service.assertMember("h1", "stranger")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("accepts an assignee inside the household", async () => {
    findFirst.mockResolvedValueOnce({ id: "m1" });

    await expect(service.assertMember("h1", "u2")).resolves.toBeUndefined();
  });
});
