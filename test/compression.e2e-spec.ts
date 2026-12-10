import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

/** Enough todos that the list is well above the compression threshold. */
const TODO_COUNT = 12;

describe("Response compression (e2e)", () => {
  let app: INestApplication;
  let user: TestUser;

  beforeAll(async () => {
    app = await createTestApp();
    user = await registerUser(app);
    const server = app.getHttpServer();
    for (let index = 0; index < TODO_COUNT; index += 1) {
      await request(server).post("/api/todos").set(bearer(user)).send({ description: "Eine Beschreibung, damit die Liste groß genug wird.", title: `Todo ${index}` }).expect(201);
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it("gzips a large list when the client accepts it", async () => {
    const response = await request(app.getHttpServer()).get("/api/todos").set(bearer(user)).set("Accept-Encoding", "gzip").expect(200);

    expect(response.headers["content-encoding"]).toBe("gzip");
    expect(response.body).toHaveLength(TODO_COUNT);
  });

  it("sends plain JSON to a client that does not ask for gzip", async () => {
    const response = await request(app.getHttpServer()).get("/api/todos").set(bearer(user)).set("Accept-Encoding", "identity").expect(200);

    expect(response.headers["content-encoding"]).toBeUndefined();
  });

  it("leaves small answers uncompressed", async () => {
    const response = await request(app.getHttpServer()).get("/api/health").set("Accept-Encoding", "gzip").expect(200);

    expect(response.headers["content-encoding"]).toBeUndefined();
  });
});
