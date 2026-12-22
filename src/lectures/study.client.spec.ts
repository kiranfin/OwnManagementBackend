import { Logger } from "@nestjs/common";
import { createServer, IncomingMessage, Server, ServerResponse } from "node:http";
import { AddressInfo } from "node:net";
import { STUDY_MAX_BYTES } from "./lectures.constants";
import { StudyClient } from "./study.client";

const KEY = "secret-read-key";

describe("StudyClient", () => {
  let server: Server;
  let baseUrl: string;
  let answer: (request: IncomingMessage, response: ServerResponse) => void;
  let logged: jest.SpyInstance;
  const client = new StudyClient();
  const read = () => client.overview(baseUrl, KEY);

  beforeAll(async () => {
    server = createServer((request, response) => answer(request, response));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/study`;
  });

  beforeEach(() => {
    logged = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    expect(JSON.stringify(logged.mock.calls)).not.toContain(KEY);
    jest.restoreAllMocks();
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it("asks the overview with the key", async () => {
    let seen: IncomingMessage | undefined;
    answer = (request, response) => {
      seen = request;
      response.end(JSON.stringify({ progressAt: null, subjects: [], version: 1 }));
    };

    await expect(read()).resolves.toMatchObject({ subjects: [] });
    expect(seen?.url).toBe("/study/api/overview");
    expect(seen?.headers).toMatchObject({ "user-agent": "OwnManagement", "x-api-key": KEY });
  });

  it.each([
    [401, "unauthorized"],
    [429, "rate_limited"],
    [500, "unreachable"],
    [404, "invalid"]
  ])("turns %i into %s", async (status, code) => {
    answer = (_request, response) => response.writeHead(status).end();

    await expect(read()).rejects.toMatchObject({ code });
  });

  it("does not follow a redirect", async () => {
    let calls = 0;
    answer = (_request, response) => {
      calls += 1;
      response.writeHead(302, { location: `${baseUrl}/elsewhere` }).end();
    };

    await expect(read()).rejects.toMatchObject({ code: "unreachable" });
    expect(calls).toBe(1);
  });

  it("stops reading an answer that is too large", async () => {
    answer = (_request, response) => response.end("x".repeat(STUDY_MAX_BYTES + 1));

    await expect(read()).rejects.toMatchObject({ code: "invalid" });
  });

  it("gives up on a server that does not answer", async () => {
    const short = AbortSignal.timeout(100);
    jest.spyOn(AbortSignal, "timeout").mockReturnValue(short);
    answer = () => undefined;

    await expect(read()).rejects.toMatchObject({ code: "unreachable" });
  });
});
