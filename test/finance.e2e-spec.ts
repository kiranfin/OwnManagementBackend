import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import { ScRunner } from "../src/finance/scalable/sc-runner";
import { bearer, registerUser, TestUser } from "./test-app";

jest.mock("../src/finance/fints/bank-url", () => ({ assertPublicBankUrl: (url: string) => Promise.resolve(url) }));
jest.mock("../src/finance/fints/readonly-fints", () => {
  const approval = (reference: string) => ({ challenge: "Bitte in der Banking App bestätigen", status: "needs_approval", tanReference: reference });
  const accounts = [{ currency: "EUR", externalId: "0532013000:0", iban: "DE89370400440532013000", name: "Girokonto", type: "CheckingAccount" }];
  const balance = { currency: "EUR", date: new Date(), value: 1234.56 };
  const bookings = [
    { amount: -23.84, bookingDate: new Date(), bookingText: "Kartenzahlung", purpose: "Kartenzahlung girocard", remoteName: "REWE Markt", valueDate: new Date() },
    { amount: 1120, bookingDate: new Date(), bookingText: "Gutschrift", purpose: "Gehalt", remoteName: "Arbeitgeber GmbH", valueDate: new Date() }
  ];
  let synchronisations = 0;

  class FakeFints {
    static open() {
      return Promise.resolve(new FakeFints());
    }
    bankingInformation = { bpd: { bankName: "Testbank" } };
    tanMethodId = 942;
    tanMethods() {
      return [{ decoupled: true, id: 942, name: "pushTAN" }];
    }
    selectTanMethod() {}
    synchronize() {
      synchronisations += 1;

      return Promise.resolve(synchronisations % 2 === 1 ? { data: [], status: "done" } : approval("sync-ref"));
    }
    synchronizeWithTan() {
      return Promise.resolve({ data: accounts, status: "done" });
    }
    getBalance() {
      return Promise.resolve({ data: balance, status: "done" });
    }
    getBookings() {
      return Promise.resolve({ data: bookings, status: "done" });
    }
  }

  return { ReadonlyFints: FakeFints };
});

const fixture = (name: string): unknown => JSON.parse(readFileSync(join(__dirname, "../src/finance/scalable/fixtures", name), "utf8"));

/** Stands in for the `sc` binary: answers the read commands from the recorded fixtures and a login that prints a code. */
const login = { child: { kill: () => undefined }, exitCode: null as number | null, output: "Open https://example.test/device and enter the code ABCD-1234" };
const fakeRunner = {
  removeFolder: () => Promise.resolve(),
  runJson: (_id: string, name: string) => {
    const files: Record<string, string> = { cashBreakdown: "cash-breakdown.json", chart: "chart.json", holdings: "holdings.json", portfolios: "portfolios.json", quote: "quote.json", savingsPlans: "savings-plans.json", transactions: "transactions.json" };

    return Promise.resolve(files[name] ? fixture(files[name]) : { data: {}, ok: true });
  },
  startLogin: () => Promise.resolve(login)
};

type Answer = { challenge?: string; pendingId?: string; result?: { accounts: { id: string }[]; connectionId: string }; status: string };

async function eventually<T>(read: () => Promise<T | null>): Promise<T> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const value = await read();

    if (value !== null) return value;

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error("The expected state never appeared");
}

describe("Finanzen (e2e)", () => {
  let app: INestApplication;
  let owner: TestUser;
  let stranger: TestUser;

  const api = (user = owner) => ({
    delete: (path: string) => request(app.getHttpServer()).delete(`/api/finance${path}`).set(bearer(user)),
    get: (path: string) => request(app.getHttpServer()).get(`/api/finance${path}`).set(bearer(user)),
    post: (path: string) => request(app.getHttpServer()).post(`/api/finance${path}`).set(bearer(user)),
    put: (path: string) => request(app.getHttpServer()).put(`/api/finance${path}`).set(bearer(user))
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ScRunner).useValue(fakeRunner).compile();

    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
    owner = await registerUser(app);
    stranger = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  describe("password check", () => {
    it("answers 204 for the right password and 401 for a wrong one", async () => {
      await request(app.getHttpServer()).post("/api/auth/verify-password").set(bearer(owner)).send({ password: "secret-password" }).expect(204);
      await request(app.getHttpServer()).post("/api/auth/verify-password").set(bearer(stranger)).send({ password: "wrong-password" }).expect(401);
      await request(app.getHttpServer()).post("/api/auth/verify-password").send({ password: "secret-password" }).expect(401);
    });
  });

  it("needs a signed in user", async () => {
    await request(app.getHttpServer()).get("/api/finance/overview").expect(401);
  });

  it("starts empty", async () => {
    const overview = (await api().get("/overview").expect(200)).body as { accounts: unknown[] };

    expect(overview.accounts).toEqual([]);
    expect((await api().get("/connections").expect(200)).body).toEqual([]);
  });

  describe("bank account through FinTS", () => {
    let connectionId: string;
    let accountId: string;

    it("connects, waits for the approval on the phone and then finishes", async () => {
      const waiting = (await api().post("/fints/connect").send({ blz: "37040044", bankUrl: "https://fints.example.test/fints", loginName: "login", pin: "12345" }).expect(200)).body as Answer;

      expect(waiting).toMatchObject({ challenge: expect.any(String) as string, status: "approval" });

      await api(stranger).get(`/fints/pending/${waiting.pendingId}`).expect(404);

      const finished = (await api().get(`/fints/pending/${waiting.pendingId}`).expect(200)).body as Answer;

      expect(finished.status).toBe("done");
      connectionId = finished.result?.connectionId ?? "";
      accountId = finished.result?.accounts[0]?.id ?? "";
      expect(connectionId).not.toBe("");
    });

    it("never returns the login or the full IBAN", async () => {
      const text = JSON.stringify((await api().get("/connections").expect(200)).body);

      expect(text).not.toContain("12345");
      expect(text).not.toContain("DE89370400440532013000");
      expect(text).not.toContain("secretCipher");
    });

    it("reads balance and bookings and shows them", async () => {
      expect((await api().post(`/connections/${connectionId}/sync`).expect(200)).body).toMatchObject({ status: "done" });

      const overview = (await api().get("/overview").expect(200)).body as { accounts: { balanceCents: number }[] };

      expect(overview.accounts[0]?.balanceCents).toBe(123456);

      const page = (await api().get(`/accounts/${accountId}/transactions`).expect(200)).body as { items: { amountCents: number; id: string }[] };

      expect(page.items.map((item) => item.amountCents).sort((a, b) => a - b)).toEqual([-2384, 112000]);

      await api().get(`/transactions/${page.items[0]?.id}`).expect(200);
      expect((await api().get(`/accounts/${accountId}/transactions?q=rewe`).expect(200)).body).toMatchObject({ items: [{ amountCents: -2384 }] });
    });

    it("answers 429 when it is asked again right away", async () => {
      await api().post(`/connections/${connectionId}/sync`).expect(429);
    });

    it("keeps other users out with 404", async () => {
      await api(stranger).get(`/accounts/${accountId}`).expect(404);
      await api(stranger).get(`/accounts/${accountId}/transactions`).expect(404);
      await api(stranger).post(`/connections/${connectionId}/sync`).expect(404);
      await api(stranger).delete(`/connections/${connectionId}`).expect(404);
      expect((await api(stranger).get("/overview").expect(200)).body).toMatchObject({ accounts: [] });
    });

    it("validates the connect form", async () => {
      await api().post("/fints/connect").send({ blz: "123", bankUrl: "http://plain.example.test", loginName: "x", pin: "1" }).expect(400);
    });

    it("removes the connection with everything under it", async () => {
      await api().delete(`/connections/${connectionId}`).expect(200);
      await api().get(`/accounts/${accountId}`).expect(404);
    });
  });

  describe("depot through the Scalable CLI", () => {
    let connectionId: string;

    it("shows the login code and finishes when the browser login is done", async () => {
      const start = (await api().post("/scalable/login").expect(200)).body as { code: string | null; loginId: string; url: string };

      expect(start).toMatchObject({ code: "ABCD-1234", url: "https://example.test/device" });
      connectionId = start.loginId;

      await api(stranger).get(`/scalable/login/${connectionId}`).expect(404);
      expect((await api().get(`/scalable/login/${connectionId}`).expect(200)).body).toEqual({ status: "waiting" });
    });

    it("offers the depots after the login and reads the chosen one", async () => {
      login.exitCode = 0;

      const done = (await api().get(`/scalable/login/${connectionId}`).expect(200)).body as { portfolios: { id: string }[]; status: string };

      expect(done.status).toBe("done");
      expect(done.portfolios.map((portfolio) => portfolio.id)).toContain("pfAAAAAAAAAAAAAAAAAAAA");

      await api().put(`/connections/${connectionId}/portfolio`).send({ portfolioId: "pf_unknown" }).expect(422);
      await api(stranger).put(`/connections/${connectionId}/portfolio`).send({ portfolioId: "pfAAAAAAAAAAAAAAAAAAAA" }).expect(404);
      await api().put(`/connections/${connectionId}/portfolio`).send({ portfolioId: "pfAAAAAAAAAAAAAAAAAAAA" }).expect(200);

      const depot = await eventually(async () => {
        // The first read runs in the background, until it has written the depot account the answer is 404.
        const response = await api().get("/depot?range=1W");
        const body = response.body as { holdings?: { id: string }[] };

        return response.status === 200 && body.holdings?.length ? { holdings: body.holdings } : null;
      });

      expect(depot.holdings.length).toBeGreaterThan(0);
      await api().get(`/holdings/${depot.holdings[0]?.id}`).expect(200);
      await api(stranger).get(`/holdings/${depot.holdings[0]?.id}`).expect(404);
    });

    it("shows the history and the changes from Scalable's own numbers", async () => {
      const depot = (await api().get("/depot?range=1M").expect(200)).body as {
        chart: { deltaBp: number; deltaCents: number; points: unknown[]; source: string };
        dayChange: { bp: number };
        gain: { cents: number } | null;
        holdings: { dayChangeBp: number | null }[];
      };

      expect(depot.chart).toMatchObject({ deltaBp: 569, deltaCents: 80200, source: "scalable" });
      expect(depot.chart.points).toHaveLength(3);
      expect(depot.dayChange.bp).toBe(569);
      expect(depot.gain?.cents).toBeGreaterThan(0);
      expect(depot.holdings.map((holding) => holding.dayChangeBp)).toContain(166);

      const overview = (await api().get("/overview").expect(200)).body as { accounts: { dayChange: { bp: number } | null; kind: string }[]; ranges: Record<string, { deltaBp: number; points: unknown[] }> };

      expect(overview.ranges["1M"]).toMatchObject({ deltaBp: 569 });
      expect(overview.ranges["1M"].points.length).toBeGreaterThan(1);
      expect(overview.accounts.find((account) => account.kind === "DEPOT")?.dayChange?.bp).toBe(569);
    });

    it("rejects an unknown depot range", async () => {
      await api().get("/depot?range=5Y").expect(400);
    });

    it("has no route to trade, transfer or change a savings plan", async () => {
      for (const path of ["/trade", "/transfer", "/orders", "/savings-plans"]) {
        await api().post(path).send({}).expect(404);
        await api().put(path).send({}).expect(404);
      }
    });

    it("removes the depot connection", async () => {
      await api().delete(`/connections/${connectionId}`).expect(200);
      expect((await api().get("/connections").expect(200)).body).toEqual([]);
    });
  });
});
