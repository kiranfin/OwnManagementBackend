import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import { readFixture } from "../src/uni/fixtures/read-fixture";
import { UniFeedClient } from "../src/uni/uni-feed.client";
import { UniSyncService } from "../src/uni/uni-sync.service";
import { bearer, registerUser, TestUser } from "./test-app";

/** The fixtures hold the winter semester 2026/27, so the clock stands still inside it. Only `Date` is faked. */
const NOW = new Date("2026-12-14T10:00:00Z");
const REAL_TIMERS = ["hrtime", "nextTick", "performance", "queueMicrotask", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback", "setImmediate", "clearImmediate", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] as const;

const CAMPUS_URL = "https://campus.uni-stuttgart.de/cusonline/ical?token=abc123";
const ILIAS_URL = "https://ilias3.uni-stuttgart.de/calendar.php?token=abc123";

type Todo = { endAt: string; externalKey: string | null; id: string; priorityLane: string; reminderAt: string | null; status: string; title: string; uniCourseId: string | null };
type Course = { abbreviation: string; archived: boolean; deadlineCount: number; exam: { startAt: string } | null; id: string; slots: unknown[]; title: string };
type Link = { assignedBy: string | null; courseId: string | null; label: string; objectKey: string; suggestion: string | null };

describe("Uni (e2e)", () => {
  let app: INestApplication;
  let owner: TestUser;
  let stranger: TestUser;
  const server = () => app.getHttpServer() as Parameters<typeof request>[0];

  const todos = async (user: TestUser) => (await request(server()).get("/api/todos").set(bearer(user)).expect(200)).body as Todo[];
  const courses = async (user: TestUser) => (await request(server()).get("/api/uni/courses").set(bearer(user)).expect(200)).body as Course[];
  const links = async (user: TestUser) => (await request(server()).get("/api/uni/ilias-links").set(bearer(user)).expect(200)).body as Link[];
  const uniTodos = async (user: TestUser) => (await todos(user)).filter((todo) => todo.externalKey?.startsWith("ilias:"));
  const examTodoEnding = async (endAt: string) => (await todos(owner)).find((todo) => todo.externalKey?.startsWith("exam:") && todo.endAt === endAt);

  beforeAll(async () => {
    jest.useFakeTimers({ doNotFake: [...REAL_TIMERS], now: NOW });

    const feedClient = {
      fetch: (url: string) => Promise.resolve(readFixture(url.startsWith("https://campus") ? "campus.sample.ics" : "ilias.sample.ics"))
    };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(UniFeedClient).useValue(feedClient).compile();

    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
    owner = await registerUser(app);
    stranger = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
    jest.useRealTimers();
  });

  it("rejects links of another host or the wrong kind, and never answers with the link itself", async () => {
    await request(server()).put("/api/uni/feeds/CAMPUS").set(bearer(owner)).send({ url: "https://evil.example.com/ical?token=abc" }).expect(400);
    await request(server()).put("/api/uni/feeds/CAMPUS").set(bearer(owner)).send({ url: ILIAS_URL }).expect(400);
    const wrongKind = await request(server()).put("/api/uni/feeds/ILIAS").set(bearer(owner)).send({ url: "https://ilias3.uni-stuttgart.de/login.php" }).expect(400);

    expect((wrongKind.body as { message: string }).message).toBe("Das ist kein ILIAS Kalender Link");
    await request(server()).put("/api/uni/feeds/OTHER").set(bearer(owner)).send({ url: CAMPUS_URL }).expect(400);
  });

  it("imports the C@MPUS feed into courses with exams", async () => {
    const saved = await request(server()).put("/api/uni/feeds/CAMPUS").set(bearer(owner)).send({ url: CAMPUS_URL }).expect(200);

    expect(saved.body).toMatchObject({ host: "campus.uni-stuttgart.de", lastError: null, source: "CAMPUS", urlHint: "…c123" });
    expect(JSON.stringify(saved.body)).not.toContain("token");

    const list = await courses(owner);
    expect(list.length).toBeGreaterThanOrEqual(5);
    expect(list.filter((course) => course.exam).length).toBe(3);
  });

  it("imports ILIAS deadlines as todos in the Uni lane, once, with the evening reminder", async () => {
    await request(server()).put("/api/uni/feeds/ILIAS").set(bearer(owner)).send({ url: ILIAS_URL }).expect(200);

    const imported = await uniTodos(owner);
    const blatt4 = imported.find((todo) => todo.title === "Blatt 4");

    expect(blatt4).toMatchObject({ endAt: "2026-12-20T22:59:00.000Z", priorityLane: "UNI_WORK", reminderAt: "2026-12-19T19:00:00.000Z", status: "OPEN" });

    await app.get(UniSyncService).syncUser(owner.id);
    expect((await uniTodos(owner)).length).toBe(imported.length);
  });

  it("keeps a done todo done through the next sync", async () => {
    const [todo] = await uniTodos(owner);
    await request(server()).patch(`/api/todos/${todo.id}/complete`).set(bearer(owner)).expect(200);

    await app.get(UniSyncService).syncUser(owner.id);

    const after = (await uniTodos(owner)).find((item) => item.id === todo.id);
    expect(after?.status).toBe("DONE");
  });

  it("blocks a second manual sync inside the cooldown", async () => {
    const response = await request(server()).post("/api/uni/sync").set(bearer(owner)).expect(429);

    expect((response.body as { message: string }).message).toBe("Bitte warte kurz, gerade wurde synchronisiert");
  });

  it("lists ILIAS objects and moves their todos when the user assigns a course", async () => {
    const before = await links(owner);
    const sheets = before.find((link) => link.objectKey === "exc:4663205");
    const course = (await courses(owner)).find((item) => item.title.startsWith("Komplexit"));

    expect(sheets).toBeDefined();
    expect(course).toBeDefined();

    await request(server()).put("/api/uni/ilias-links").set(bearer(owner)).send({ courseId: null, ignored: false, objectKeys: ["exc:4663205"] }).expect(200);
    const moved = await request(server()).put("/api/uni/ilias-links").set(bearer(owner)).send({ courseId: course?.id, objectKeys: ["exc:4663205"] }).expect(200);

    expect((moved.body as Link[]).find((link) => link.objectKey === "exc:4663205")).toMatchObject({ assignedBy: "USER", courseId: course?.id });
    const sheetTodos = (await uniTodos(owner)).filter((todo) => todo.title.startsWith("Blatt"));
    expect(sheetTodos.length).toBeGreaterThan(0);
    expect(sheetTodos.every((todo) => todo.uniCourseId === course?.id)).toBe(true);

    await app.get(UniSyncService).syncUser(owner.id);
    expect((await links(owner)).find((link) => link.objectKey === "exc:4663205")?.assignedBy).toBe("USER");
  });

  it("answers the today overview", async () => {
    const today = await request(server()).get("/api/uni/today").set(bearer(owner)).expect(200);
    const body = today.body as { deadlines: Array<{ title: string }>; status: { feeds: number }; nextExam: unknown };

    expect(body.status.feeds).toBe(2);
    expect(body.deadlines.map((deadline) => deadline.title)).toContain("Blatt 4");
    expect(body.nextExam).not.toBeNull();
  });

  it("updates settings and courses, and limits the events range", async () => {
    const settings = await request(server()).patch("/api/uni/settings").set(bearer(owner)).send({ reminder: "DAY_BEFORE" }).expect(200);
    expect(settings.body).toMatchObject({ autoAssign: true, reminder: "DAY_BEFORE" });

    const [course] = await courses(owner);
    const patched = await request(server()).patch(`/api/uni/courses/${course.id}`).set(bearer(owner)).send({ abbreviation: " ab ", color: "TEAL" }).expect(200);
    expect(patched.body).toMatchObject({ abbreviation: "ab", color: "TEAL" });
    await request(server()).patch(`/api/uni/courses/${course.id}`).set(bearer(owner)).send({ abbreviation: "TOOLONG" }).expect(400);

    await request(server()).get("/api/uni/events?from=2026-12-14T00:00:00Z&to=2027-03-14T00:00:00Z").set(bearer(owner)).expect(400);
    const week = await request(server()).get("/api/uni/events?from=2026-12-14T00:00:00Z&to=2026-12-21T00:00:00Z").set(bearer(owner)).expect(200);
    expect((week.body as { events: unknown[] }).events.length).toBeGreaterThan(0);
  });

  it("shows another user nothing and lets them touch nothing", async () => {
    const [course] = await courses(owner);
    const [event] = (await request(server()).get("/api/uni/events?from=2026-12-14T00:00:00Z&to=2026-12-21T00:00:00Z").set(bearer(owner))).body.events as Array<{ id: string }>;

    expect(await courses(stranger)).toEqual([]);
    expect(await links(stranger)).toEqual([]);
    expect(await uniTodos(stranger)).toEqual([]);
    expect((await request(server()).get("/api/uni/feeds").set(bearer(stranger)).expect(200)).body).toEqual([]);

    await request(server()).patch(`/api/uni/courses/${course.id}`).set(bearer(stranger)).send({ color: "RED" }).expect(404);
    await request(server()).patch(`/api/uni/events/${event.id}`).set(bearer(stranger)).send({ dismissed: true }).expect(404);
    await request(server()).put("/api/uni/ilias-links").set(bearer(stranger)).send({ courseId: course.id, objectKeys: ["exc:4663205"] }).expect(400);
    await request(server()).post("/api/todos").set(bearer(stranger)).send({ title: "Abgabe", uniCourseId: course.id }).expect(400);
  });

  it("creates a submission by hand for an own course", async () => {
    const [course] = await courses(owner);
    const created = await request(server()).post("/api/todos").set(bearer(owner)).send({ area: "UNI", priorityLane: "UNI_WORK", title: "Eigene Abgabe", uniCourseId: course.id }).expect(201);

    expect(created.body).toMatchObject({ sourceMissingAt: null, uniCourseId: course.id });
  });

  it("renames a course and merges two courses, which stay merged through the next sync", async () => {
    const before = await courses(owner);
    const source = before.find((item) => item.title.startsWith("Komplexit"));
    const target = before.find((item) => item.id !== source?.id);

    expect(source).toBeDefined();
    expect(target).toBeDefined();

    const renamed = await request(server()).patch(`/api/uni/courses/${target?.id}`).set(bearer(owner)).send({ title: "  Mein Fach  " }).expect(200);
    expect(renamed.body).toMatchObject({ title: "Mein Fach" });
    await request(server()).patch(`/api/uni/courses/${target?.id}`).set(bearer(owner)).send({ title: "   " }).expect(400);

    await request(server()).post(`/api/uni/courses/${source?.id}/merge`).set(bearer(owner)).send({ intoId: source?.id }).expect(400);
    await request(server()).post(`/api/uni/courses/${source?.id}/merge`).set(bearer(stranger)).send({ intoId: target?.id }).expect(404);
    await request(server()).post(`/api/uni/courses/${source?.id}/merge`).set(bearer(owner)).send({ intoId: "missing" }).expect(404);

    const merged = await request(server()).post(`/api/uni/courses/${source?.id}/merge`).set(bearer(owner)).send({ intoId: target?.id }).expect(201);
    expect(merged.body).toMatchObject({ id: target?.id, title: "Mein Fach" });

    const after = await courses(owner);
    expect(after.length).toBe(before.length - 1);
    expect(after.some((item) => item.id === source?.id)).toBe(false);
    expect((await uniTodos(owner)).some((todo) => todo.uniCourseId === source?.id)).toBe(false);

    await app.get(UniSyncService).syncUser(owner.id, "CAMPUS");
    const synced = await courses(owner);
    expect(synced.length).toBe(after.length);
    expect(synced.find((item) => item.id === target?.id)?.title).toBe("Mein Fach");
  });

  it("edits an exam by hand and an imported deadline, and the next sync keeps both", async () => {
    const withExam = (await courses(owner)).find((item) => item.exam);
    const exam = withExam?.exam as { id: string; startAt: string };

    expect(exam).toBeDefined();

    const startAt = "2027-03-10T08:00:00.000Z";
    const edited = await request(server()).patch(`/api/uni/events/${exam.id}`).set(bearer(owner)).send({ endAt: "2027-03-10T10:00:00.000Z", location: "  Audimax  ", startAt }).expect(200);
    expect(edited.body).toMatchObject({ location: "Audimax", startAt });

    await request(server()).patch(`/api/uni/events/${exam.id}`).set(bearer(owner)).send({ endAt: "2027-03-10T07:00:00.000Z" }).expect(400);
    await request(server()).patch(`/api/uni/events/${exam.id}`).set(bearer(stranger)).send({ location: "x" }).expect(404);

    const [lecture] = (await request(server()).get("/api/uni/events?from=2026-12-14T00:00:00Z&to=2026-12-21T00:00:00Z").set(bearer(owner))).body.events as Array<{ id: string }>;
    await request(server()).patch(`/api/uni/events/${lecture.id}`).set(bearer(owner)).send({ location: "x" }).expect(400);

    const [deadline] = await uniTodos(owner);
    await request(server()).patch(`/api/todos/${deadline.id}`).set(bearer(owner)).send({ title: "Mein Blatt" }).expect(200);

    await app.get(UniSyncService).syncUser(owner.id);

    const after = (await courses(owner)).find((item) => item.id === withExam?.id);
    expect(after?.exam).toMatchObject({ id: exam.id, location: "Audimax", startAt });
    expect((await todos(owner)).find((todo) => todo.id === deadline.id)?.title).toBe("Mein Blatt");
    expect(await examTodoEnding("2027-03-10T10:00:00.000Z")).toMatchObject({ priorityLane: "UNI_WORK", uniCourseId: withExam?.id });

    await request(server()).patch(`/api/uni/events/${exam.id}`).set(bearer(owner)).send({ dismissed: true }).expect(200);
    expect((await courses(owner)).find((item) => item.id === withExam?.id)?.exam).toBeNull();
    expect(await examTodoEnding("2027-03-10T10:00:00.000Z")).toBeUndefined();
  });

  it("adds a course by hand and deletes it again", async () => {
    const created = await request(server()).post("/api/uni/courses").set(bearer(owner)).send({ abbreviation: "EIG", color: "RED", title: "  Eigenes Fach  " }).expect(201);
    expect(created.body).toMatchObject({ abbreviation: "EIG", archived: false, color: "RED", title: "Eigenes Fach" });

    await request(server()).post("/api/uni/courses").set(bearer(owner)).send({ title: "eigenes fach" }).expect(400);
    await request(server()).post("/api/uni/courses").set(bearer(owner)).send({ title: "!!!" }).expect(400);

    const id = (created.body as Course).id;
    await request(server()).delete(`/api/uni/courses/${id}`).set(bearer(stranger)).expect(404);
    await request(server()).delete(`/api/uni/courses/${id}`).set(bearer(owner)).expect(200);

    expect((await courses(owner)).some((item) => item.id === id)).toBe(false);
  });

  it("hides a course from C@MPUS for good when it is deleted, and brings it back when it is added again", async () => {
    const before = await courses(owner);
    const course = before.find((item) => !item.archived && item.title.startsWith("Optische")) ?? before.find((item) => !item.archived && !item.exam);

    expect(course).toBeDefined();

    await request(server()).delete(`/api/uni/courses/${course?.id}`).set(bearer(owner)).expect(200);
    await app.get(UniSyncService).syncUser(owner.id, "CAMPUS");

    const after = await courses(owner);
    expect(after.length).toBe(before.length);
    expect(after.find((item) => item.id === course?.id)).toMatchObject({ archived: true, slots: [] });

    const back = await request(server()).post("/api/uni/courses").set(bearer(owner)).send({ title: course?.title }).expect(201);
    expect(back.body).toMatchObject({ archived: false, id: course?.id });

    await app.get(UniSyncService).syncUser(owner.id, "CAMPUS");
    expect((await courses(owner)).find((item) => item.id === course?.id)?.slots.length).toBeGreaterThan(0);
  });

  it("adds an exam by hand to a course, and the sync leaves it alone", async () => {
    const course = (await courses(owner)).find((item) => !item.archived && !item.exam);

    expect(course).toBeDefined();

    const submissionsBefore = course?.deadlineCount;
    const exam = { endAt: "2027-03-15T10:00:00.000Z", location: " Audimax ", startAt: "2027-03-15T08:00:00.000Z" };
    await request(server()).post(`/api/uni/courses/${course?.id}/exams`).set(bearer(owner)).send({ ...exam, endAt: exam.startAt }).expect(400);
    await request(server()).post(`/api/uni/courses/${course?.id}/exams`).set(bearer(stranger)).send(exam).expect(404);

    const added = await request(server()).post(`/api/uni/courses/${course?.id}/exams`).set(bearer(owner)).send(exam).expect(201);
    expect(added.body).toMatchObject({ exam: { location: "Audimax", startAt: exam.startAt }, id: course?.id });

    await app.get(UniSyncService).syncUser(owner.id);
    await app.get(UniSyncService).syncUser(owner.id, "CAMPUS");

    expect((await courses(owner)).find((item) => item.id === course?.id)?.exam).toMatchObject({ location: "Audimax", startAt: exam.startAt });

    // The exam is a todo in the calendar at once, it is no submission, and a second sync does not double it.
    const examTodo = await examTodoEnding(exam.endAt);
    expect(examTodo).toMatchObject({ priorityLane: "UNI_WORK", title: `Prüfung: ${course?.title}`, uniCourseId: course?.id });
    expect((await todos(owner)).filter((todo) => todo.externalKey === examTodo?.externalKey).length).toBe(1);
    expect((await courses(owner)).find((item) => item.id === course?.id)).toMatchObject({ deadlineCount: submissionsBefore });
  });

  it("removes a feed and keeps its todos", async () => {
    const count = (await uniTodos(owner)).length;

    await request(server()).delete("/api/uni/feeds/ILIAS").set(bearer(owner)).expect(200);

    expect(((await request(server()).get("/api/uni/feeds").set(bearer(owner))).body as unknown[]).length).toBe(1);
    expect((await uniTodos(owner)).length).toBe(count);
  });
});
