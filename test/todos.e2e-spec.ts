import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

describe("Todos (e2e)", () => {
  let app: INestApplication;
  let owner: TestUser;
  let stranger: TestUser;

  beforeAll(async () => {
    app = await createTestApp();
    owner = await registerUser(app);
    stranger = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it("creates, lists, completes, reopens and deletes a todo", async () => {
    const server = app.getHttpServer();
    const created = await request(server).post("/api/todos").set(bearer(owner)).send({ title: "Steuer machen" }).expect(201);
    const id = created.body.id as string;

    const list = await request(server).get("/api/todos").set(bearer(owner)).expect(200);
    expect(JSON.stringify(list.body)).toContain(id);

    const completed = await request(server).patch(`/api/todos/${id}/complete`).set(bearer(owner)).expect(200);
    expect(completed.body.completedAt).not.toBeNull();

    const reopened = await request(server).patch(`/api/todos/${id}/reopen`).set(bearer(owner)).expect(200);
    expect(reopened.body.completedAt).toBeNull();

    await request(server).patch(`/api/todos/${id}`).set(bearer(owner)).send({ title: "Steuer erledigen" }).expect(200);
    await request(server).delete(`/api/todos/${id}`).set(bearer(owner)).expect(200);
    await request(server).get(`/api/todos/${id}`).set(bearer(owner)).expect(404);
  });

  it("never shows or changes todos of another user", async () => {
    const server = app.getHttpServer();
    const created = await request(server).post("/api/todos").set(bearer(owner)).send({ title: "Privat" }).expect(201);
    const id = created.body.id as string;

    const list = await request(server).get("/api/todos").set(bearer(stranger)).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(id);

    await request(server).get(`/api/todos/${id}`).set(bearer(stranger)).expect(404);
    await request(server).patch(`/api/todos/${id}`).set(bearer(stranger)).send({ title: "Gehackt" }).expect(404);
    await request(server).delete(`/api/todos/${id}`).set(bearer(stranger)).expect(404);
  });

  it("rejects an invalid todo", async () => {
    await request(app.getHttpServer()).post("/api/todos").set(bearer(owner)).send({ startAt: "gestern" }).expect(400);
  });
});
