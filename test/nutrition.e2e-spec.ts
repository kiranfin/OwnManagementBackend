import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

const DAY = "2026-12-09";

describe("Nutrition (e2e)", () => {
  let app: INestApplication;
  let owner: TestUser;
  let stranger: TestUser;

  beforeAll(async () => {
    // Open Food Facts is never called for real in tests.
    jest.spyOn(global, "fetch").mockResolvedValue({ json: () => Promise.resolve({ hits: [] }), ok: true, status: 200 } as Response);
    app = await createTestApp();
    owner = await registerUser(app, "Owner");
    stranger = await registerUser(app, "Fremd");
  });

  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  const api = () => request(app.getHttpServer());

  it("creates a custom food, logs it, edits, copies and deletes the entry", async () => {
    const food = await api()
      .post("/api/nutrition/foods")
      .set(bearer(owner))
      .send({ carbs: 50, fat: 10, kcal: 400, name: "Eigener Riegel", portions: [{ amount: 40, label: "1 Riegel" }], protein: 8, unit: "G" })
      .expect(201);

    const entry = await api()
      .post("/api/nutrition/entries")
      .set(bearer(owner))
      .send({ amount: 40, clientId: "e2e-1", day: DAY, foodId: food.body.id, meal: "SNACK", portionLabel: "1 Riegel" })
      .expect(201);
    expect(entry.body).toMatchObject({ kcal: 160, name: "Eigener Riegel" });

    const replay = await api().post("/api/nutrition/entries").set(bearer(owner)).send({ amount: 40, clientId: "e2e-1", day: DAY, foodId: food.body.id, meal: "SNACK" }).expect(201);
    expect(replay.body.id).toBe(entry.body.id);

    const day = await api().get(`/api/nutrition/day/${DAY}`).set(bearer(owner)).expect(200);
    expect(day.body.totals.kcal).toBe(160);
    expect(day.body.meals.find((meal: { meal: string }) => meal.meal === "SNACK").entries).toHaveLength(1);
    expect(day.body.goal.kcal).toBe(2000);

    const patched = await api().patch(`/api/nutrition/entries/${entry.body.id}`).set(bearer(owner)).send({ amount: 80, meal: "DINNER" }).expect(200);
    expect(patched.body).toMatchObject({ amount: 80, kcal: 320, meal: "DINNER" });

    const copies = await api().post("/api/nutrition/entries/copy").set(bearer(owner)).send({ entryIds: [entry.body.id], toDay: "2026-12-10", toMeal: "LUNCH" }).expect(201);
    expect(copies.body).toHaveLength(1);

    await api().delete(`/api/nutrition/entries/${entry.body.id}`).set(bearer(owner)).expect(200);
    const after = await api().get(`/api/nutrition/day/${DAY}`).set(bearer(owner)).expect(200);
    expect(after.body.totals.kcal).toBe(0);
  });

  it("keeps the items of a combo, replaces them on update and logs one serving", async () => {
    const food = (name: string, kcal: number) =>
      api().post("/api/nutrition/foods").set(bearer(owner)).send({ carbs: 10, fat: 1, kcal, name, protein: 5, unit: "G" }).expect(201);
    const [oats, milk] = [await food("Haferflocken", 400), await food("Milch", 50)];

    const created = await api()
      .post("/api/nutrition/combos")
      .set(bearer(owner))
      .send({ items: [{ amount: 100, foodId: oats.body.id }, { amount: 200, foodId: milk.body.id }], name: "Frühstück", servings: 2 })
      .expect(201);
    expect(created.body.items).toHaveLength(2);
    expect(created.body.totals.kcal).toBe(500);
    expect(created.body.perServing.kcal).toBe(250);

    const list = await api().get("/api/nutrition/combos").set(bearer(owner)).expect(200);
    expect(list.body.find((combo: { id: string }) => combo.id === created.body.id).items).toHaveLength(2);

    const updated = await api().patch(`/api/nutrition/combos/${created.body.id}`).set(bearer(owner)).send({ items: [{ amount: 50, foodId: oats.body.id }], name: "Frühstück", servings: 1 }).expect(200);
    expect(updated.body.items).toHaveLength(1);

    const logged = await api().post(`/api/nutrition/combos/${created.body.id}/log`).set(bearer(owner)).send({ clientId: "combo-1", day: DAY, meal: "BREAKFAST" }).expect(201);
    expect(logged.body).toHaveLength(1);
  });

  it("keeps entries and foods private", async () => {
    const food = await api().post("/api/nutrition/foods").set(bearer(owner)).send({ carbs: 1, fat: 1, kcal: 20, name: "Privat", protein: 1, unit: "G" }).expect(201);
    const entry = await api().post("/api/nutrition/entries").set(bearer(owner)).send({ amount: 10, clientId: "e2e-private", day: DAY, foodId: food.body.id, meal: "LUNCH" }).expect(201);

    await api().patch(`/api/nutrition/entries/${entry.body.id}`).set(bearer(stranger)).send({ amount: 5 }).expect(404);
    await api().delete(`/api/nutrition/entries/${entry.body.id}`).set(bearer(stranger)).expect(404);
    await api().post("/api/nutrition/entries").set(bearer(stranger)).send({ amount: 10, clientId: "x", day: DAY, foodId: food.body.id, meal: "LUNCH" }).expect(404);
    await api().delete(`/api/nutrition/foods/${food.body.id}`).set(bearer(stranger)).expect(404);
    await api().delete(`/api/nutrition/water/${entry.body.id}`).set(bearer(stranger)).expect(404);
    await api().get(`/api/nutrition/day/${DAY}`).expect(401);
  });

  it("creates a snack entry for juice and removes it with the drink", async () => {
    const water = await api().post("/api/nutrition/water").set(bearer(owner)).send({ clientId: "w-juice", day: "2026-12-11", kind: "JUICE", ml: 200 }).expect(201);

    const day = await api().get("/api/nutrition/day/2026-12-11").set(bearer(owner)).expect(200);
    expect(day.body.water.totalMl).toBe(200);
    expect(day.body.totals.kcal).toBe(90);

    await api().delete(`/api/nutrition/water/${water.body.id}`).set(bearer(owner)).expect(200);
    const after = await api().get("/api/nutrition/day/2026-12-11").set(bearer(owner)).expect(200);
    expect(after.body.water.totalMl).toBe(0);
    expect(after.body.totals.kcal).toBe(0);
  });

  it("replaces the weight of a day on a second PUT", async () => {
    await api().put("/api/nutrition/weight/2026-12-09").set(bearer(owner)).send({ kg: 80 }).expect(200);
    await api().put("/api/nutrition/weight/2026-12-09").set(bearer(owner)).send({ kg: 79.5 }).expect(200);

    const list = await api().get("/api/nutrition/weight").set(bearer(owner)).expect(200);
    expect(list.body).toEqual([{ day: "2026-12-09", kg: 79.5 }]);
  });

  it("rejects an invalid day and macros that do not add up", async () => {
    await api().get("/api/nutrition/day/2026-02-31").set(bearer(owner)).expect(400);
    await api().put("/api/nutrition/profile").set(bearer(owner)).send({ carbsPct: 50 }).expect(400);
  });

  it("computes the goal from the profile and the weight", async () => {
    await api().put("/api/nutrition/profile").set(bearer(owner)).send({ birthYear: 1990, goal: "KEEP", heightCm: 180, sex: "MALE" }).expect(200);

    const profile = await api().get("/api/nutrition/profile").set(bearer(owner)).expect(200);
    expect(profile.body.computed.kcalGoal).toBeGreaterThan(2000);
    expect(profile.body.computed.missing).toEqual([]);
  });

  it("keeps the step goal in the profile and sends it with the day", async () => {
    const walker = await registerUser(app, "Schritte");
    const fresh = await api().get(`/api/nutrition/day/${DAY}`).set(bearer(walker)).expect(200);
    expect(fresh.body.goal).toMatchObject({ stepLengthCm: 72, steps: 10000 });

    await api().put("/api/nutrition/profile").set(bearer(walker)).send({ heightCm: 180, stepGoal: 8000, stepGoalNotify: false }).expect(200);
    const day = await api().get(`/api/nutrition/day/${DAY}`).set(bearer(walker)).expect(200);
    expect(day.body.goal).toMatchObject({ stepGoalNotify: false, stepLengthCm: 75, steps: 8000 });

    const own = await api().put("/api/nutrition/profile").set(bearer(walker)).send({ stepLengthCm: 80 }).expect(200);
    expect(own.body.profile).toMatchObject({ stepGoalNotify: false, stepLengthCm: 80 });
    await api().put("/api/nutrition/profile").set(bearer(walker)).send({ stepGoal: 500 }).expect(400);
  });

  it("lists the activity of a range of days", async () => {
    const walker = await registerUser(app, "Aktiv");
    await api().put("/api/nutrition/activity/2026-12-10").set(bearer(walker)).send({ activeKcal: 300, steps: 11020 }).expect(200);
    await api().put("/api/nutrition/activity/2026-12-08").set(bearer(walker)).send({ activeKcal: 120, steps: 4210 }).expect(200);
    await api().put("/api/nutrition/activity/2026-11-30").set(bearer(walker)).send({ activeKcal: 90, steps: 3000 }).expect(200);

    const range = await api().get("/api/nutrition/activity?from=2026-12-01&to=2026-12-11").set(bearer(walker)).expect(200);
    expect(range.body).toEqual([
      { activeKcal: 120, day: "2026-12-08", steps: 4210 },
      { activeKcal: 300, day: "2026-12-10", steps: 11020 }
    ]);

    const others = await api().get("/api/nutrition/activity?from=2026-12-01&to=2026-12-11").set(bearer(stranger)).expect(200);
    expect(others.body).toEqual([]);
    await api().get("/api/nutrition/activity?from=2025-01-01&to=2026-12-11").set(bearer(walker)).expect(400);
    await api().get("/api/nutrition/activity?from=2026-12-01").set(bearer(walker)).expect(400);
  });

  it("keeps sleep nights per user and never lets an estimate replace a correction", async () => {
    const sleeper = await registerUser(app, "Schlaf");
    const night = { asleepMin: 420, awakenings: [], awakeMin: 10, bedAt: "2026-12-20T22:30:00.000Z", clientId: "c1", confidence: "OK", source: "PHONE", wakeAt: "2026-12-21T06:00:00.000Z" };

    await api().put("/api/nutrition/sleep/2026-12-21").set(bearer(sleeper)).send(night).expect(200);
    const fixed = await api().put("/api/nutrition/sleep/2026-12-21").set(bearer(sleeper)).send({ ...night, asleepMin: 395, bedAt: "2026-12-20T23:15:00.000Z", clientId: "c2", corrected: true, source: "MANUAL" }).expect(200);
    expect(fixed.body).toMatchObject({ bedAt: "2026-12-20T23:15:00.000Z", corrected: true, source: "MANUAL" });

    const withEstimate = await api().put("/api/nutrition/sleep/2026-12-22").set(bearer(sleeper)).send({ ...night, clientId: "w1", phoneBedAt: "2026-12-21T22:50:00.000Z", phoneWakeAt: "2026-12-22T06:10:00.000Z", source: "HEALTH_CONNECT", wakeAt: "2026-12-22T06:00:00.000Z", bedAt: "2026-12-21T22:30:00.000Z" }).expect(200);
    expect(withEstimate.body).toMatchObject({ phoneBedAt: "2026-12-21T22:50:00.000Z", phoneWakeAt: "2026-12-22T06:10:00.000Z", source: "HEALTH_CONNECT" });

    const estimate = await api().put("/api/nutrition/sleep/2026-12-21").set(bearer(sleeper)).send({ ...night, clientId: "c3" }).expect(200);
    expect(estimate.body).toMatchObject({ bedAt: "2026-12-20T23:15:00.000Z", source: "MANUAL" });

    const range = await api().get("/api/nutrition/sleep?from=2026-12-01&to=2026-12-31").set(bearer(sleeper)).expect(200);
    expect(range.body).toHaveLength(2);
    const others = await api().get("/api/nutrition/sleep?from=2026-12-01&to=2026-12-31").set(bearer(stranger)).expect(200);
    expect(others.body).toEqual([]);

    await api().put("/api/nutrition/sleep/2026-12-21").set(bearer(sleeper)).send({ ...night, wakeAt: "2026-12-20T20:00:00.000Z" }).expect(400);
    await api().get("/api/nutrition/sleep?from=2025-01-01&to=2026-12-31").set(bearer(sleeper)).expect(400);
    await api().delete("/api/nutrition/sleep/2026-12-21").set(bearer(sleeper)).expect(200);
    const gone = await api().get("/api/nutrition/sleep?from=2026-12-01&to=2026-12-31").set(bearer(sleeper)).expect(200);
    expect(gone.body).toHaveLength(1);
    expect(gone.body[0]).toMatchObject({ day: "2026-12-22", source: "HEALTH_CONNECT" });
  });

  it("keeps brushings per user, replaces a typed entry and never brings a deleted one back", async () => {
    const brusher = await registerUser(app, "Zaehne");
    const add = (body: object) => api().post("/api/nutrition/brushing").set(bearer(brusher)).send(body).expect(201);
    const range = () => api().get("/api/nutrition/brushing?from=2026-12-01&to=2026-12-31").set(bearer(brusher)).expect(200);
    const manual = { clientId: "m1", day: "2026-12-28", durationSec: 120, source: "MANUAL", startedAt: "2026-12-28T06:05:00.000Z" };
    const brushed = { avgPressureMn: 1900, batteryEnd: 64, clientId: "b1", day: "2026-12-28", durationSec: 90, highPressureSec: 0, lowPressureSec: 6, maxPressureMn: 3400, mode: 0, source: "BRUSH", startedAt: "2026-12-28T06:00:00.000Z" };

    const typed = await add(manual);
    const first = await add(brushed);
    expect(first.body).toMatchObject({ replacedId: typed.body.session.id, session: { durationSec: 90, mode: 0 } });
    expect((await range()).body).toHaveLength(1);

    const longer = await add({ ...brushed, durationSec: 121 });
    expect(longer.body.session).toMatchObject({ durationSec: 121, id: first.body.session.id });

    await api().delete(`/api/nutrition/brushing/${first.body.session.id}`).set(bearer(stranger)).expect(404);
    await api().delete(`/api/nutrition/brushing/${first.body.session.id}`).set(bearer(brusher)).expect(200);
    const replay = await add({ ...brushed, durationSec: 130 });
    expect(replay.body.session).toBeNull();
    expect((await range()).body).toEqual([]);

    const others = await api().get("/api/nutrition/brushing?from=2026-12-01&to=2026-12-31").set(bearer(stranger)).expect(200);
    expect(others.body).toEqual([]);
    await api().put("/api/nutrition/profile").set(bearer(brusher)).send({ brushGoalSec: 150, brushPerDay: 3 }).expect(200);
    const profile = await api().get("/api/nutrition/profile").set(bearer(brusher)).expect(200);
    expect(profile.body.profile).toMatchObject({ brushGoalSec: 150, brushPerDay: 3 });
    await api().post("/api/nutrition/brushing").set(bearer(brusher)).send({ ...manual, durationSec: 0 }).expect(400);
  });

  it("finds basic foods first and merges Open Food Facts hits", async () => {
    const result = await api().get("/api/nutrition/foods/search?q=apfel").set(bearer(owner)).expect(200);

    expect(result.body.items[0]).toMatchObject({ name: "Apfel", source: "BASIC" });
  });

  it("returns stats for a range with the streak", async () => {
    const stats = await api().get("/api/nutrition/stats?from=2026-12-09&to=2026-12-11").set(bearer(owner)).expect(200);

    expect(stats.body.days).toHaveLength(3);
    expect(stats.body).toHaveProperty("streak");
  });
});
