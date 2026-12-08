import { PrismaService } from "../prisma/prisma.service";
import { PushService } from "./push.service";

const payload = { body: "Lea hat Bad putzen erledigt", data: { id: "t1", module: "household" as const }, title: "Haushalt" };

function setup() {
  const prisma = {
    pushDevice: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }), findMany: jest.fn(), upsert: jest.fn().mockResolvedValue({}) }
  };
  const fetchMock = jest.spyOn(global, "fetch");
  return { fetchMock, prisma, service: new PushService(prisma as unknown as PrismaService) };
}

const answer = (body: unknown, ok = true, status = 200) => ({ json: () => Promise.resolve(body), ok, status }) as Response;

describe("PushService", () => {
  afterEach(() => jest.restoreAllMocks());

  it("moves a token to the user who registers it", async () => {
    const { prisma, service } = setup();

    await service.registerDevice("u2", "ExponentPushToken[abc]", "android");

    expect(prisma.pushDevice.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { platform: "android", token: "ExponentPushToken[abc]", userId: "u2" }, where: { token: "ExponentPushToken[abc]" } })
    );
    expect(prisma.pushDevice.upsert.mock.calls[0][0].update).toMatchObject({ userId: "u2" });
  });

  it("only removes a token of the user themself", async () => {
    const { prisma, service } = setup();

    await service.removeDevice("u1", "ExponentPushToken[abc]");

    expect(prisma.pushDevice.deleteMany).toHaveBeenCalledWith({ where: { token: "ExponentPushToken[abc]", userId: "u1" } });
  });

  it("sends nothing without devices", async () => {
    const { fetchMock, prisma, service } = setup();
    prisma.pushDevice.findMany.mockResolvedValue([]);

    await service.sendToUsers(["u1"], payload);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends in batches of 100 with the channel and data", async () => {
    const { fetchMock, prisma, service } = setup();
    prisma.pushDevice.findMany.mockResolvedValue(Array.from({ length: 150 }, (_, index) => ({ token: `ExponentPushToken[${index}]` })));
    fetchMock.mockResolvedValue(answer({ data: [] }));

    await service.sendToUsers(["u1"], payload);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = JSON.parse(fetchMock.mock.calls[0][1]?.body as string) as Record<string, unknown>[];
    expect(first).toHaveLength(100);
    expect(first[0]).toMatchObject({ body: payload.body, channelId: "shared-household", data: payload.data, title: "Haushalt", to: "ExponentPushToken[0]" });
    expect(JSON.parse(fetchMock.mock.calls[1][1]?.body as string)).toHaveLength(50);
  });

  it("deletes tokens the push service no longer knows", async () => {
    const { fetchMock, prisma, service } = setup();
    prisma.pushDevice.findMany.mockResolvedValue([{ token: "ExponentPushToken[a]" }, { token: "ExponentPushToken[b]" }]);
    fetchMock.mockResolvedValue(answer({ data: [{ status: "ok" }, { details: { error: "DeviceNotRegistered" }, status: "error" }] }));

    await service.sendToUsers(["u1"], payload);

    expect(prisma.pushDevice.deleteMany).toHaveBeenCalledWith({ where: { token: { in: ["ExponentPushToken[b]"] } } });
  });

  it("never throws when the push service is down", async () => {
    const { fetchMock, prisma, service } = setup();
    prisma.pushDevice.findMany.mockResolvedValue([{ token: "ExponentPushToken[a]" }]);
    fetchMock.mockRejectedValue(new Error("offline"));

    await expect(service.sendToUsers(["u1"], payload)).resolves.toBeUndefined();
  });
});
