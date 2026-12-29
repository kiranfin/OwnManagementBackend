import { INestApplication } from "@nestjs/common";
import { rm } from "node:fs/promises";
import request from "supertest";
import { E2E_RELEASE_DIR, E2E_RELEASE_TOKEN } from "./e2e-env";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

describe("Desktop updates (e2e)", () => {
  let app: INestApplication;
  let user: TestUser;
  const installer = Buffer.from("not really an installer");

  const publish = (token: string, version: string) =>
    request(app.getHttpServer())
      .post("/api/desktop/releases")
      .set("Authorization", `Bearer ${token}`)
      .field("version", version)
      .field("signature", "c2lnbmF0dXJl\n")
      .field("notes", "- something new")
      .attach("file", installer, "setup.exe");

  const check = (currentVersion: string) =>
    request(app.getHttpServer()).get(`/api/desktop/update?current_version=${currentVersion}`).set(bearer(user));

  beforeAll(async () => {
    await rm(E2E_RELEASE_DIR, { force: true, recursive: true });
    app = await createTestApp();
    user = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
    await rm(E2E_RELEASE_DIR, { force: true, recursive: true });
  });

  it("takes an installer only with the release token", async () => {
    await publish("wrong", "0.31.7").expect(401);
    await publish(user.accessToken, "0.31.7").expect(401);
    await check("0.31.6").expect(204);
  });

  it("offers a newer version and hands out its installer to signed in users only", async () => {
    await publish(E2E_RELEASE_TOKEN, "0.31.7").expect(201);

    const update = await check("0.31.6").expect(200);
    expect(update.body).toMatchObject({
      notes: "- something new",
      signature: "c2lnbmF0dXJl",
      url: "https://om.e2e.test/api/desktop/download/OwnManagement_0.31.7_x64-setup.exe",
      version: "0.31.7"
    });
    await check("0.31.7").expect(204);
    await check("0.32.0").expect(204);

    const path = "/api/desktop/download/OwnManagement_0.31.7_x64-setup.exe";
    await request(app.getHttpServer()).get(path).expect(401);
    const download = await request(app.getHttpServer()).get(path).set(bearer(user)).buffer(true).expect(200);
    expect(download.headers["content-length"]).toBe(String(installer.length));
  });

  it("refuses wrong versions and unknown files", async () => {
    await publish(E2E_RELEASE_TOKEN, "../0.31.8").expect(400);
    await request(app.getHttpServer()).get("/api/desktop/update").set(bearer(user)).expect(400);
    await request(app.getHttpServer()).get("/api/desktop/download/0.31.7.json").set(bearer(user)).expect(404);
    await request(app.getHttpServer()).get("/api/desktop/update?current_version=0.31.6").expect(401);
  });
});
