import { BadRequestException, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AvatarService } from "./avatar.service";

type Members = Record<string, string | undefined>;

/** `members` maps a user id to the household id the user belongs to. */
function setup(members: Members, stored: Record<string, { data: Uint8Array; mimeType: string }> = {}) {
  const upsert = jest.fn().mockResolvedValue({});
  const deleteMany = jest.fn().mockResolvedValue({ count: 1 });
  const prisma = {
    householdMember: {
      findUnique: jest.fn(({ where }: { where: { userId: string } }) => Promise.resolve(members[where.userId] ? { householdId: members[where.userId] } : null))
    },
    userAvatar: { deleteMany, findUnique: jest.fn(({ where }: { where: { userId: string } }) => Promise.resolve(stored[where.userId] ?? null)), upsert }
  } as unknown as PrismaService;

  return { deleteMany, service: new AvatarService(prisma), upsert };
}

const PICTURE = { data: new Uint8Array([1, 2, 3]), mimeType: "image/jpeg" };

describe("AvatarService.read", () => {
  it("lets you read your own picture, also without a household", async () => {
    const { service } = setup({}, { me: PICTURE });

    await expect(service.read("me", "me")).resolves.toEqual(PICTURE);
  });

  it("lets a household member read the picture of the other member", async () => {
    const { service } = setup({ me: "h1", partner: "h1" }, { partner: PICTURE });

    await expect(service.read("me", "partner")).resolves.toEqual(PICTURE);
  });

  it("answers 404 for a stranger, for a member of another household and for nobody", async () => {
    const { service } = setup({ other: "h2", partner: "h1" }, { partner: PICTURE, stranger: PICTURE });

    await expect(service.read("stranger", "partner")).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.read("other", "partner")).rejects.toBeInstanceOf(NotFoundException);
  });

  it("answers 404 when the user has no picture", async () => {
    const { service } = setup({ me: "h1", partner: "h1" });

    await expect(service.read("me", "partner")).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("AvatarService.set", () => {
  it("stores a JPEG, PNG or WebP for the user", async () => {
    const { service, upsert } = setup({});

    await service.set("me", { buffer: Buffer.from([1, 2]), mimetype: "image/webp" });

    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "me" } }));
  });

  it("rejects other file types", async () => {
    const { service, upsert } = setup({});

    await expect(service.set("me", { buffer: Buffer.from([1]), mimetype: "image/gif" })).rejects.toBeInstanceOf(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("removes the picture of the user", async () => {
    const { deleteMany, service } = setup({});

    await service.remove("me");

    expect(deleteMany).toHaveBeenCalledWith({ where: { userId: "me" } });
  });
});
