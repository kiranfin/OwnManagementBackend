import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

type Gift = { done: boolean; doneAt: string | null; id: string; position: number; priceCents: number | null; title: string };
type Birthday = { giftIdeas: Gift[]; id: string; leadDays: number | null; name: string };

describe("Birthdays (e2e)", () => {
  let app: INestApplication;
  let owner: TestUser;
  let stranger: TestUser;

  const api = (user = owner) => ({
    delete: (path: string) => request(app.getHttpServer()).delete(`/api/birthdays${path}`).set(bearer(user)),
    get: (path = "") => request(app.getHttpServer()).get(`/api/birthdays${path}`).set(bearer(user)),
    patch: (path: string) => request(app.getHttpServer()).patch(`/api/birthdays${path}`).set(bearer(user)),
    post: (path = "") => request(app.getHttpServer()).post(`/api/birthdays${path}`).set(bearer(user))
  });
  const createPerson = async (body: Record<string, unknown>, user = owner) => (await api(user).post().send(body).expect(201)).body as Birthday;

  beforeAll(async () => {
    app = await createTestApp();
    owner = await registerUser(app);
    stranger = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it("stores the lead time and answers every person with a gift list", async () => {
    const person = await createPerson({ day: 3, leadDays: 14, month: 5, name: "Lena" });
    expect(person).toMatchObject({ giftIdeas: [], leadDays: 14 });

    const off = (await api().patch(`/${person.id}`).send({ leadDays: 0 }).expect(200)).body as Birthday;
    expect(off.leadDays).toBe(0);

    const standard = (await api().patch(`/${person.id}`).send({ leadDays: null }).expect(200)).body as Birthday;
    expect(standard.leadDays).toBeNull();

    await api().post().send({ day: 1, leadDays: 99, month: 1, name: "Zu lang" }).expect(400);
  });

  it("adds, edits, orders and removes gift ideas", async () => {
    const person = await createPerson({ day: 9, month: 9, name: "Ben" });
    const first = (await api().post(`/${person.id}/gifts`).send({ note: "Blau", priceCents: 2999, title: " Buch ", url: "https://example.com/buch" }).expect(201)).body as Gift;
    const second = (await api().post(`/${person.id}/gifts`).send({ title: "Tasse" }).expect(201)).body as Gift;
    expect(first).toMatchObject({ done: false, position: 0, priceCents: 2999, title: "Buch" });
    expect(second.position).toBe(1);

    const bought = (await api().patch(`/gifts/${first.id}`).send({ done: true, priceCents: null }).expect(200)).body as Gift;
    expect(bought.done).toBe(true);
    expect(bought.doneAt).not.toBeNull();
    expect(bought.priceCents).toBeNull();

    const list = (await api().get().expect(200)).body as Birthday[];
    expect(list.find((entry) => entry.id === person.id)?.giftIdeas.map((gift) => gift.title)).toEqual(["Buch", "Tasse"]);

    const cleared = (await api().delete(`/${person.id}/gifts?done=true`).expect(200)).body as { removed: number };
    expect(cleared.removed).toBe(1);
    await api().delete(`/gifts/${second.id}`).expect(200);

    const after = (await api().get().expect(200)).body as Birthday[];
    expect(after.find((entry) => entry.id === person.id)?.giftIdeas).toEqual([]);
  });

  it("rejects bad gift input and a missing done flag", async () => {
    const person = await createPerson({ day: 1, month: 2, name: "Eva" });

    await api().post(`/${person.id}/gifts`).send({ title: "" }).expect(400);
    await api().post(`/${person.id}/gifts`).send({ title: "X", url: "javascript:alert(1)" }).expect(400);
    await api().delete(`/${person.id}/gifts`).expect(400);
    await api().delete(`/${person.id}/gifts?done=false`).expect(400);
  });

  it("limits a person to 50 gift ideas", async () => {
    const person = await createPerson({ day: 4, month: 4, name: "Viele" });

    for (let index = 0; index < 50; index++) {
      await api().post(`/${person.id}/gifts`).send({ title: `Idee ${index}` }).expect(201);
    }
    await api().post(`/${person.id}/gifts`).send({ title: "Zu viel" }).expect(400);
  });

  it("never lets another user see or change gift ideas", async () => {
    const person = await createPerson({ day: 6, month: 6, name: "Privat" });
    const gift = (await api().post(`/${person.id}/gifts`).send({ title: "Geheim" }).expect(201)).body as Gift;

    await api(stranger).post(`/${person.id}/gifts`).send({ title: "X" }).expect(404);
    await api(stranger).patch(`/gifts/${gift.id}`).send({ done: true }).expect(404);
    await api(stranger).delete(`/gifts/${gift.id}`).expect(404);
    await api(stranger).delete(`/${person.id}/gifts?done=true`).expect(404);
    expect(JSON.stringify((await api(stranger).get().expect(200)).body)).not.toContain(gift.id);
  });

  it("imports people and skips duplicates and impossible dates", async () => {
    await createPerson({ day: 12, month: 12, name: "Anna Alt" });

    const response = await api()
      .post("/import")
      .send({
        entries: [
          { day: 12, month: 12, name: " anna alt " },
          { day: 1, month: 3, name: "Carl", year: 1990 },
          { day: 1, month: 3, name: "CARL" },
          { day: 30, month: 2, name: "Unmöglich" },
          { day: 29, month: 2, name: "Schaltjahr" }
        ]
      })
      .expect(201);

    expect(response.body).toEqual({ created: 2, invalid: 1, skipped: 2 });
    const names = ((await api().get().expect(200)).body as Birthday[]).map((entry) => entry.name);
    expect(names).toEqual(expect.arrayContaining(["Carl", "Schaltjahr"]));
    expect(names).not.toContain("Unmöglich");

    const again = await api().post("/import").send({ entries: [{ day: 1, month: 3, name: "carl" }] }).expect(201);
    expect(again.body).toEqual({ created: 0, invalid: 0, skipped: 1 });
  });

  it("rejects an empty or oversized import", async () => {
    await api().post("/import").send({ entries: [] }).expect(400);
    const entries = Array.from({ length: 201 }, (_, index) => ({ day: 1, month: 1, name: `P${index}` }));
    await api().post("/import").send({ entries }).expect(400);
  });
});
