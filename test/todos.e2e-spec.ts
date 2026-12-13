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

  it("keeps the fields a partial update does not send", async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post("/api/todos")
      .set(bearer(owner))
      .send({ description: "Mit Beleg", startAt: "2030-03-04T09:00:00.000Z", title: "Steuer" })
      .expect(201);
    const id = created.body.id as string;

    const renamed = await request(server).patch(`/api/todos/${id}`).set(bearer(owner)).send({ title: "Steuer 2030" }).expect(200);
    expect(renamed.body).toMatchObject({ description: "Mit Beleg", startAt: "2030-03-04T09:00:00.000Z" });

    const cleared = await request(server).patch(`/api/todos/${id}`).set(bearer(owner)).send({ startAt: null }).expect(200);
    expect(cleared.body.startAt).toBeNull();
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

describe("Repeating todos and subtasks (e2e)", () => {
  let app: INestApplication;
  let owner: TestUser;
  let stranger: TestUser;
  const create = (body: Record<string, unknown>, user = owner) =>
    request(app.getHttpServer()).post("/api/todos").set(bearer(user)).send(body);
  const patch = (path: string, user = owner) => request(app.getHttpServer()).patch(`/api/todos${path}`).set(bearer(user));
  const listOpen = async (user = owner) => {
    const response = await request(app.getHttpServer()).get("/api/todos?status=OPEN").set(bearer(user)).expect(200);
    return response.body as Array<{ id: string; seriesId: string | null; startAt: string; subtasks: Array<{ done: boolean; title: string }>; title: string }>;
  };

  beforeAll(async () => {
    app = await createTestApp();
    owner = await registerUser(app);
    stranger = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it("needs a start date for a repeating todo", async () => {
    await create({ recurrenceType: "DAILY", title: "Ohne Start" }).expect(400);
    await create({ recurrenceType: "CUSTOM_INTERVAL", startAt: "2030-01-01T09:00:00Z", title: "Ohne Intervall" }).expect(400);
    await create({ recurrenceType: "DAILY", recurrenceWeekdays: [1], startAt: "2030-01-01T09:00:00Z", title: "Falsch" }).expect(400);
  });

  it("creates the next occurrence on complete and takes it away on reopen", async () => {
    const created = await create({
      endAt: "2030-01-07T10:00:00Z",
      recurrenceType: "WEEKLY",
      startAt: "2030-01-07T09:00:00Z",
      subtasks: ["Eins", "Zwei"],
      title: "Müll rausstellen"
    }).expect(201);
    const first = created.body as { id: string; seriesId: string; subtasks: Array<{ id: string }> };
    expect(first.seriesId).toBe(first.id);

    await patch(`/subtasks/${first.subtasks[0].id}`).send({ done: true }).expect(200);

    const completed = await patch(`/${first.id}/complete`).expect(200);
    const body = completed.body as { completedAt: string | null; next: { id: string; endAt: string; seriesId: string; startAt: string; subtasks: Array<{ done: boolean }>; title: string } };
    expect(body.completedAt).not.toBeNull();
    expect(body.next.title).toBe("Müll rausstellen");
    expect(body.next.seriesId).toBe(first.id);
    expect(new Date(body.next.startAt).getUTCDay()).toBe(1);
    expect(new Date(body.next.startAt).getTime()).toBeGreaterThan(Date.now());
    expect(new Date(body.next.endAt).getTime() - new Date(body.next.startAt).getTime()).toBe(3_600_000);
    expect(body.next.subtasks.map((subtask) => subtask.done)).toEqual([false, false]);

    const again = await patch(`/${first.id}/complete`).expect(200);
    expect((again.body as { next: { id: string } }).next.id).toBe(body.next.id);

    const reopened = await patch(`/${first.id}/reopen`).expect(200);
    expect((reopened.body as { completedAt: string | null }).completedAt).toBeNull();
    await request(app.getHttpServer()).get(`/api/todos/${body.next.id}`).set(bearer(owner)).expect(404);
  });

  it("stops after the until date", async () => {
    const created = await create({
      recurrenceType: "DAILY",
      recurrenceUntil: "2030-01-02T00:00:00Z",
      startAt: "2030-01-01T09:00:00Z",
      title: "Nur kurz"
    }).expect(201);

    const completed = await patch(`/${(created.body as { id: string }).id}/complete`).expect(200);
    expect((completed.body as { next: unknown }).next).toBeNull();
  });

  it("answers next null for a todo that does not repeat", async () => {
    const created = await create({ title: "Einmalig" }).expect(201);
    const completed = await patch(`/${(created.body as { id: string }).id}/complete`).expect(200);

    expect((completed.body as { next: unknown }).next).toBeNull();
  });

  it("skips an occurrence: the open one is deleted and the next created", async () => {
    const created = await create({ recurrenceType: "MONTHLY", startAt: "2030-01-31T09:00:00Z", title: "Miete" }).expect(201);
    const id = (created.body as { id: string }).id;

    const skipped = await patch(`/${id}/skip`).expect(200);
    const next = (skipped.body as { next: { id: string; seriesId: string } }).next;
    expect(next.seriesId).toBe(id);
    await request(app.getHttpServer()).get(`/api/todos/${id}`).set(bearer(owner)).expect(404);
    await request(app.getHttpServer()).get(`/api/todos/${next.id}`).set(bearer(owner)).expect(200);

    const plain = await create({ title: "Normal" }).expect(201);
    await patch(`/${(plain.body as { id: string }).id}/skip`).expect(400);
  });

  it("ends a series with ?series=true and keeps done occurrences", async () => {
    const created = await create({ recurrenceType: "DAILY", startAt: "2030-02-01T09:00:00Z", title: "Serie" }).expect(201);
    const first = (created.body as { id: string }).id;
    const completed = await patch(`/${first}/complete`).expect(200);
    const next = (completed.body as { next: { id: string } }).next.id;

    await request(app.getHttpServer()).delete(`/api/todos/${next}?series=true`).set(bearer(owner)).expect(200);

    await request(app.getHttpServer()).get(`/api/todos/${next}`).set(bearer(owner)).expect(404);
    await request(app.getHttpServer()).get(`/api/todos/${first}`).set(bearer(owner)).expect(200);
    expect((await listOpen()).filter((todo) => todo.seriesId === first)).toHaveLength(0);
  });

  it("turns a todo into a repeating one and back through an update", async () => {
    const created = await create({ startAt: "2030-03-04T09:00:00Z", title: "Wird Serie" }).expect(201);
    const id = (created.body as { id: string }).id;

    const repeating = await patch(`/${id}`).send({ recurrenceType: "WEEKLY", recurrenceWeekdays: [4, 1] }).expect(200);
    expect(repeating.body).toMatchObject({ recurrenceType: "WEEKLY", recurrenceWeekdays: [1, 4], seriesId: id });

    await patch(`/${id}`).send({ startAt: null }).expect(400);

    const plain = await patch(`/${id}`).send({ recurrenceType: null }).expect(200);
    expect(plain.body).toMatchObject({ recurrenceType: null, recurrenceWeekdays: [] });
  });

  it("manages subtasks: add, edit, order, limit and delete", async () => {
    const created = await create({ title: "Packliste" }).expect(201);
    const id = (created.body as { id: string }).id;
    const server = app.getHttpServer();

    const a = (await request(server).post(`/api/todos/${id}/subtasks`).set(bearer(owner)).send({ title: " Zelt " }).expect(201)).body as { id: string; title: string };
    const b = (await request(server).post(`/api/todos/${id}/subtasks`).set(bearer(owner)).send({ title: "Schlafsack" }).expect(201)).body as { id: string };
    expect(a.title).toBe("Zelt");

    await patch(`/subtasks/${b.id}`).send({ done: true, title: "Schlafsack warm" }).expect(200);
    const ordered = await request(server).put(`/api/todos/${id}/subtasks/order`).set(bearer(owner)).send({ ids: [b.id, a.id] }).expect(200);
    expect((ordered.body as Array<{ title: string }>).map((subtask) => subtask.title)).toEqual(["Schlafsack warm", "Zelt"]);
    await request(server).put(`/api/todos/${id}/subtasks/order`).set(bearer(owner)).send({ ids: [a.id] }).expect(400);

    const todo = await request(server).get(`/api/todos/${id}`).set(bearer(owner)).expect(200);
    expect((todo.body as { subtasks: Array<{ title: string }> }).subtasks.map((subtask) => subtask.title)).toEqual(["Schlafsack warm", "Zelt"]);

    await request(server).delete(`/api/todos/subtasks/${a.id}`).set(bearer(owner)).expect(200);

    for (let index = 0; index < 29; index++) {
      await request(server).post(`/api/todos/${id}/subtasks`).set(bearer(owner)).send({ title: `Teil ${index}` }).expect(201);
    }
    await request(server).post(`/api/todos/${id}/subtasks`).set(bearer(owner)).send({ title: "Zu viel" }).expect(400);
  });

  it("never lets another user touch subtasks", async () => {
    const created = await create({ subtasks: ["Geheim"], title: "Privat" }).expect(201);
    const body = created.body as { id: string; subtasks: Array<{ id: string }> };
    const server = app.getHttpServer();

    await request(server).post(`/api/todos/${body.id}/subtasks`).set(bearer(stranger)).send({ title: "X" }).expect(404);
    await patch(`/subtasks/${body.subtasks[0].id}`, stranger).send({ done: true }).expect(404);
    await request(server).delete(`/api/todos/subtasks/${body.subtasks[0].id}`).set(bearer(stranger)).expect(404);
    await request(server).put(`/api/todos/${body.id}/subtasks/order`).set(bearer(stranger)).send({ ids: [] }).expect(404);
    await patch(`/${body.id}/skip`, stranger).expect(404);
  });
});
