import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { bearer, createTestApp, registerUser } from "./test-app";

describe("Auth (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it("reports health including the database", async () => {
    const response = await request(app.getHttpServer()).get("/api/health").expect(200);

    expect(response.body).toMatchObject({ status: "ok" });
  });

  it("registers, logs in and returns the profile", async () => {
    const user = await registerUser(app, "Kiran");

    await request(app.getHttpServer()).post("/api/auth/login").send({ email: user.email.toUpperCase(), password: "secret-password" }).expect(201);

    const me = await request(app.getHttpServer()).get("/api/auth/me").set(bearer(user)).expect(200);
    expect(me.body).toMatchObject({ displayName: "Kiran", email: user.email, id: user.id });
    expect(me.body).not.toHaveProperty("passwordHash");
  });

  it("rejects a second account with the same email", async () => {
    const user = await registerUser(app);

    await request(app.getHttpServer()).post("/api/auth/register").send({ email: user.email, password: "another-password" }).expect(409);
  });

  it("rejects a wrong password and requests without token", async () => {
    const user = await registerUser(app);

    await request(app.getHttpServer()).post("/api/auth/login").send({ email: user.email, password: "wrong-password" }).expect(401);
    await request(app.getHttpServer()).get("/api/auth/me").expect(401);
    await request(app.getHttpServer()).get("/api/auth/me").set({ Authorization: "Bearer broken" }).expect(401);
  });

  it("validates input and refuses unknown fields", async () => {
    await request(app.getHttpServer()).post("/api/auth/register").send({ email: "not-an-email", password: "secret-password" }).expect(400);
    await request(app.getHttpServer()).post("/api/auth/register").send({ email: "short@e2e.test", password: "short" }).expect(400);
    await request(app.getHttpServer())
      .post("/api/auth/register")
      .send({ email: "extra@e2e.test", isAdmin: true, password: "secret-password" })
      .expect(400);
  });

  it("refreshes tokens and invalidates them on logout", async () => {
    const user = await registerUser(app);

    const refreshed = await request(app.getHttpServer()).post("/api/auth/refresh").send({ refreshToken: user.refreshToken }).expect(201);
    expect(refreshed.body).toHaveProperty("accessToken");

    await request(app.getHttpServer()).post("/api/auth/logout").set(bearer(user)).expect(201);
    await request(app.getHttpServer()).post("/api/auth/refresh").send({ refreshToken: refreshed.body.refreshToken }).expect(401);
  });

  it("keeps the server module closed for everyone but the owner", async () => {
    const user = await registerUser(app);

    await request(app.getHttpServer()).get("/api/server/overview").set(bearer(user)).expect(403);
  });
});
