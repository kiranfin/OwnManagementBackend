import { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { createServer, Server } from "node:http";
import request from "supertest";
import { LecturesView, SubjectView } from "../src/lectures/lectures.view";
import { PrismaService } from "../src/prisma/prisma.service";
import { E2E_STUDY_PORT } from "./e2e-env";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

/** Inside the winter semester 2026/27. Only `Date` is faked, the sync cooldown is skipped by moving it. */
const NOW = new Date("2026-12-14T10:00:00Z");
const REAL_TIMERS = ["hrtime", "nextTick", "performance", "queueMicrotask", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] as const;

const KEY = "e2e-read-key";
const URL = `http://127.0.0.1:${E2E_STUDY_PORT}`;

const lecture = (subject: string, number: number, changes: object = {}) => ({
  date: null,
  id: `${subject}-v${number}`,
  number,
  position: 0,
  readAt: null,
  readingMinutes: 10,
  title: `Vorlesung ${number}`,
  ...changes
});
const subject = (id: string, title: string, count: number) => ({
  examDate: "2027-03-09",
  id,
  lectures: Array.from({ length: count }, (_, index) => lecture(id, index + 1)),
  title
});

describe("Lectures (e2e)", () => {
  let app: INestApplication;
  let study: Server;
  let owner: TestUser;
  let stranger: TestUser;
  let down = false;
  let calls = 0;
  let subjects = [subject("kta", "Theo 3: Komplexitätstheorie und Algorithmik", 3), subject("linux", "Linux SQ", 4)];
  const server = () => app.getHttpServer() as Parameters<typeof request>[0];

  const view = async (user: TestUser) => (await request(server()).get("/api/lectures").set(bearer(user)).expect(200)).body as LecturesView;
  const sync = async (user: TestUser) => (await request(server()).post("/api/lectures/sync").set(bearer(user)).expect(201)).body as LecturesView;
  const connect = (user: TestUser, key = KEY, url = URL) => request(server()).put("/api/lectures/connection").set(bearer(user)).send({ key, url });
  const later = () => jest.setSystemTime(Date.now() + 60_000);
  const kta = (state: LecturesView) => state.subjects[0];
  /** Which day each lecture sits on. */
  const days = (entry: SubjectView) => entry.slots.map((slot) => `${new Date(slot.startAt).toISOString().slice(5, 10)}:${slot.lecture?.number ?? "-"}`);

  async function createCourse(user: TestUser, title: string): Promise<string> {
    const response = await request(server()).post("/api/uni/courses").set(bearer(user)).send({ title }).expect(201);
    return (response.body as { id: string }).id;
  }

  async function addDates(user: TestUser, courseId: string, dates: string[]) {
    await app.get(PrismaService).uniEvent.createMany({
      data: dates.map((day) => ({
        courseId,
        endAt: new Date(`${day}T11:00:00Z`),
        kind: "LECTURE" as const,
        source: "CAMPUS" as const,
        startAt: new Date(`${day}T09:00:00Z`),
        title: "Vorlesung",
        uid: `${day}-${randomUUID()}`,
        userId: user.id
      }))
    });
  }

  beforeAll(async () => {
    jest.useFakeTimers({ doNotFake: [...REAL_TIMERS], now: NOW });

    study = createServer((incoming, response) => {
      calls += 1;
      if (down) return response.writeHead(503).end();
      if (incoming.headers["x-api-key"] !== KEY) return response.writeHead(401).end();
      return response.end(JSON.stringify({ progressAt: null, subjects, version: 1 }));
    });
    await new Promise<void>((resolve) => study.listen(E2E_STUDY_PORT, "127.0.0.1", resolve));

    app = await createTestApp();
    owner = await registerUser(app);
    stranger = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
    study.closeAllConnections();
    study.close();
    jest.useRealTimers();
  });

  it("saves nothing for a wrong key or an address that is not listed", async () => {
    const refused = await connect(owner, "wrong-key").expect(400);
    expect((refused.body as { message: string }).message).toBe("KiranfinStudy lehnt den Schlüssel ab");
    await connect(owner, KEY, "http://evil.example.com").expect(400);

    expect(await view(owner)).toMatchObject({ connection: null, subjects: [] });
  });

  it("connects, links the subject to its course and counts the lectures onto the dates", async () => {
    const courseId = await createCourse(owner, "Komplexitätstheorie und Algorithmik");
    await addDates(owner, courseId, ["2026-11-30", "2026-12-07", "2026-12-21", "2027-01-11"]);

    const response = await connect(owner).expect(200);
    const state = response.body as LecturesView;

    expect(JSON.stringify(state)).not.toContain(KEY);
    expect(state.connection).toMatchObject({ hasProgress: false, host: `127.0.0.1:${E2E_STUDY_PORT}`, lastError: null });
    expect(kta(state)).toMatchObject({ course: { id: courseId }, mode: "DATES", needsLink: false, undated: [] });
    expect(days(kta(state))).toEqual(["11-30:1", "12-07:2", "12-21:3", "01-11:-"]);
    expect(state.subjects[1]).toMatchObject({ course: null, mode: "UNDATED", needsLink: true, slots: [] });
    expect(state.subjects[1].undated).toHaveLength(4);
  });

  it("takes over changes of Study, at most once in 15 seconds", async () => {
    subjects = [{ ...subjects[0], lectures: [lecture("kta", 1, { readAt: NOW.getTime() }), ...subjects[0].lectures.slice(1)] }, subjects[1]];
    const before = calls;

    expect(kta(await sync(owner)).slots[0].lecture?.readAt).toBeNull();
    expect(calls).toBe(before);

    later();
    expect(kta(await sync(owner)).slots[0].lecture?.readAt).toBe(NOW.toISOString());
  });

  it("keeps the data while Study is down", async () => {
    down = true;
    later();
    const state = await sync(owner);
    down = false;

    expect(state.connection?.lastError).toEqual({ code: "unreachable", message: "KiranfinStudy ist nicht erreichbar" });
    expect(state.subjects).toHaveLength(2);
  });

  it("remembers a link and a pin of the user through a sync", async () => {
    const linuxCourse = await createCourse(owner, "Einführung in UNIX");
    const [first, linux] = (await view(owner)).subjects;
    const dates = (await request(server()).get(`/api/lectures/subjects/${first.id}/dates`).set(bearer(owner)).expect(200)).body as Array<{ uid: string }>;
    expect(dates).toHaveLength(4);

    await request(server()).patch(`/api/lectures/subjects/${linux.id}`).set(bearer(owner)).send({ courseId: linuxCourse }).expect(200);
    const lectureId = first.slots[1].lecture?.id;
    await request(server()).patch(`/api/lectures/items/${lectureId}/pin`).set(bearer(owner)).send({ uid: "unknown" }).expect(400);
    await request(server()).patch(`/api/lectures/items/${lectureId}/pin`).set(bearer(owner)).send({ carries: true, uid: dates[2].uid }).expect(200);

    later();
    const state = await sync(owner);
    expect(days(kta(state))).toEqual(["11-30:1", "12-21:2", "01-11:3"]);
    expect(kta(state).slots[1].lecture).toMatchObject({ carries: true, pinned: true });
    expect(kta(state).slots[0].lecture).toMatchObject({ carries: false, pinned: false });
    expect(kta(state).remoteId).toBe(subjects[0].id);
    expect(state.subjects[1].course?.id).toBe(linuxCourse);

    const reset = await request(server()).patch(`/api/lectures/items/${lectureId}/pin`).set(bearer(owner)).send({ uid: null }).expect(200);
    expect(days(kta(reset.body as LecturesView))).toEqual(["11-30:1", "12-07:2", "12-21:3", "01-11:-"]);
  });

  it("remembers the chosen listing and that a subject belongs to no course", async () => {
    const [first, linux] = (await view(owner)).subjects;

    const listed = await request(server()).patch(`/api/lectures/subjects/${first.id}`).set(bearer(owner)).send({ mode: "UNDATED" }).expect(200);
    expect(kta(listed.body as LecturesView)).toMatchObject({ mode: "UNDATED", slots: [] });
    await request(server()).patch(`/api/lectures/subjects/${first.id}`).set(bearer(owner)).send({ mode: "DATES" }).expect(200);

    const unlinked = await request(server()).patch(`/api/lectures/subjects/${linux.id}`).set(bearer(owner)).send({ courseId: null }).expect(200);
    expect((unlinked.body as LecturesView).subjects[1]).toMatchObject({ course: null, needsLink: false });
  });

  it("follows a merged course and lets go of a deleted one", async () => {
    const source = kta(await view(owner)).course?.id;
    const target = await createCourse(owner, "Theoretische Informatik");

    await request(server()).post(`/api/uni/courses/${source}/merge`).set(bearer(owner)).send({ intoId: target }).expect(201);
    expect(kta(await view(owner))).toMatchObject({ course: { id: target }, mode: "DATES" });

    await request(server()).delete(`/api/uni/courses/${target}`).set(bearer(owner)).expect(200);
    expect(kta(await view(owner))).toMatchObject({ course: null, mode: "UNDATED", needsLink: true });
  });

  it("keeps users apart", async () => {
    const [first] = (await view(owner)).subjects;
    const course = await createCourse(owner, "Fremdes Fach");
    const lectureId = first.undated[0].id;

    expect(await view(stranger)).toMatchObject({ connection: null, courses: [], subjects: [] });
    await request(server()).get(`/api/lectures/subjects/${first.id}/dates`).set(bearer(stranger)).expect(404);
    await request(server()).patch(`/api/lectures/subjects/${first.id}`).set(bearer(stranger)).send({ mode: "DATES" }).expect(404);
    await request(server()).patch(`/api/lectures/items/${lectureId}/pin`).set(bearer(stranger)).send({ uid: null }).expect(404);

    await connect(stranger).expect(200);
    const theirs = (await view(stranger)).subjects[0];
    await request(server()).patch(`/api/lectures/subjects/${theirs.id}`).set(bearer(stranger)).send({ courseId: course }).expect(404);
  });

  it("removes everything on disconnect", async () => {
    const response = await request(server()).delete("/api/lectures/connection").set(bearer(owner)).expect(200);

    expect(response.body).toMatchObject({ connection: null, subjects: [] });
    expect((await view(stranger)).subjects).toHaveLength(2);
  });
});
