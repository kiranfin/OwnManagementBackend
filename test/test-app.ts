import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";

export type TestUser = { accessToken: string; email: string; id: string; refreshToken: string };

/** The full app with the same prefix and validation as production, on the e2e database. */
export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });

  configureApp(app);
  await app.init();

  return app;
}

/** Registers a fresh user with a unique email, so tests never depend on each other. */
export async function registerUser(app: INestApplication, displayName?: string): Promise<TestUser> {
  const email = `user-${randomUUID()}@e2e.test`;
  const response = await request(app.getHttpServer())
    .post("/api/auth/register")
    .send({ displayName, email, password: "secret-password" })
    .expect(201);
  const body = response.body as { accessToken: string; refreshToken: string; user: { id: string } };

  return { accessToken: body.accessToken, email, id: body.user.id, refreshToken: body.refreshToken };
}

export const bearer = (user: TestUser) => ({ Authorization: `Bearer ${user.accessToken}` });
