import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

describe("Shared household (e2e)", () => {
  let app: INestApplication;
  let kiran: TestUser;
  let lea: TestUser;
  let stranger: TestUser;

  beforeAll(async () => {
    app = await createTestApp();
    kiran = await registerUser(app, "Kiran");
    lea = await registerUser(app, "Lea");
    stranger = await registerUser(app, "Fremd");

    const invite = await request(app.getHttpServer()).post("/api/households/invites").set(bearer(kiran)).expect(201);
    await request(app.getHttpServer()).post("/api/households/join").set(bearer(lea)).send({ code: invite.body.code }).expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it("shows both members in the household", async () => {
    const household = await request(app.getHttpServer()).get("/api/households/me").set(bearer(lea)).expect(200);

    expect(household.body.members.map((member: { displayName: string }) => member.displayName).sort()).toEqual(["Kiran", "Lea"]);
  });

  it("answers an unknown invite code with not found", async () => {
    await request(app.getHttpServer()).post("/api/households/join").set(bearer(stranger)).send({ code: "AAAAAA" }).expect(404);
  });

  it("shares a shopping list with the partner but not with strangers", async () => {
    const server = app.getHttpServer();
    const list = await request(server).post("/api/shopping-lists").set(bearer(kiran)).send({ name: "Wocheneinkauf" }).expect(201);
    const id = list.body.id as string;
    expect(list.body.shared).toBe(true);

    await request(server).post(`/api/shopping-lists/${id}/items`).set(bearer(lea)).send({ name: "Milch" }).expect(201);

    const seenByKiran = await request(server).get(`/api/shopping-lists/${id}`).set(bearer(kiran)).expect(200);
    expect(seenByKiran.body.items).toEqual([expect.objectContaining({ createdBy: expect.objectContaining({ displayName: "Lea" }), name: "Milch" })]);

    await request(server).get(`/api/shopping-lists/${id}`).set(bearer(stranger)).expect(404);
  });

  it("hands a rotating routine to the other member after completion", async () => {
    const server = app.getHttpServer();
    const task = await request(server)
      .post("/api/household")
      .set(bearer(kiran))
      .send({ assigneeId: kiran.id, recurrenceType: "WEEKLY", rotate: true, title: "Bad putzen" })
      .expect(201);

    const done = await request(server).patch(`/api/household/${task.body.id}/complete`).set(bearer(kiran)).expect(200);

    expect(done.body.assignee).toMatchObject({ displayName: "Lea", id: lea.id });
    expect(done.body.lastCompletedBy).toMatchObject({ id: kiran.id });
  });

  it("shows a profile picture to the household partner only", async () => {
    const server = app.getHttpServer();
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

    const me = await request(server).post("/api/auth/me/avatar").set(bearer(lea)).attach("file", png, { contentType: "image/png", filename: "me.png" }).expect(201);
    expect(me.body.avatarUrl).toMatch(new RegExp(`^/users/${lea.id}/avatar\\?v=\\d+$`));

    await request(server).get(`/api/users/${lea.id}/avatar`).set(bearer(kiran)).expect(200).expect("Content-Type", /image\/png/);
    await request(server).get(`/api/users/${lea.id}/avatar`).set(bearer(stranger)).expect(404);

    const household = await request(server).get("/api/households/me").set(bearer(kiran)).expect(200);
    expect(household.body.members).toEqual(expect.arrayContaining([expect.objectContaining({ avatarUrl: me.body.avatarUrl, id: lea.id })]));

    await request(server).delete("/api/auth/me/avatar").set(bearer(lea)).expect(200);
    await request(server).get(`/api/users/${lea.id}/avatar`).set(bearer(kiran)).expect(404);
  });

  it("serves the public invite page outside the api prefix", async () => {
    const response = await request(app.getHttpServer()).get("/join/abc234").expect(200);

    expect(response.headers["content-type"]).toContain("text/html");
  });
});
