import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { bearer, createTestApp, registerUser } from "./test-app";

describe("CoC and Tischtennis pass through (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it("needs a login", async () => {
    await request(app.getHttpServer()).get("/api/coc/v1/players/2PP0").expect(401);
  });

  it("says when a backend is not set up", async () => {
    const user = await registerUser(app);
    const response = await request(app.getHttpServer()).get("/api/tischtennis/search/clubs?q=tsv&page=1&pagesize=8").set(bearer(user)).expect(503);

    expect(response.body).toMatchObject({ error: { code: "notConfigured" } });
  });

  it("refuses a tag that is no tag", async () => {
    const user = await registerUser(app);

    await request(app.getHttpServer()).get("/api/coc/v1/players/..%2Fadmin").set(bearer(user)).expect(400);
  });
});
