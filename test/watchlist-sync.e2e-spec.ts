import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { bearer, createTestApp, registerUser, TestUser } from "./test-app";

type Item = {
  autoSync: boolean;
  externalId: string | null;
  nextEpisodeAt: string | null;
  nextEpisodeLabel: string | null;
  seasons: Array<{ episodes: Array<{ episodeNumber: number; synced: boolean; title: string; watched: boolean }>; seasonNumber: number }>;
  syncedAt: string | null;
  totalEpisodes: number | null;
};

const FUTURE = new Date(Date.now() + 7 * 24 * 3_600_000).toISOString();
const PAST = "2020-01-01T20:00:00+00:00";

describe("Watchlist sync (e2e)", () => {
  let app: INestApplication;
  let owner: TestUser;
  let stranger: TestUser;
  let fetchSpy: jest.SpyInstance;
  let episodes: unknown[];

  const server = () => app.getHttpServer() as Parameters<typeof request>[0];
  const post = (path: string, user = owner) => request(server()).post(`/api/watchlist${path}`).set(bearer(user));
  const createItem = async (body: Record<string, unknown>) => (await post("").send(body).expect(201)).body as Item & { id: string };

  beforeAll(async () => {
    app = await createTestApp();
    owner = await registerUser(app);
    stranger = await registerUser(app);
    const realFetch = global.fetch;

    fetchSpy = jest.spyOn(global, "fetch").mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : input.toString();

      if (url.startsWith("https://api.tvmaze.com/shows/")) return Promise.resolve(new Response(JSON.stringify(episodes)));

      return realFetch(input, init);
    });
  });

  beforeEach(() => {
    episodes = [
      { airstamp: PAST, name: "Pilot", number: 1, season: 1 },
      { airstamp: FUTURE, name: "Zwei", number: 2, season: 1 }
    ];
  });

  afterAll(async () => {
    fetchSpy.mockRestore();
    await app.close();
  });

  it("links an entry, fills in episodes and the next episode and keeps watched flags on a second sync", async () => {
    const item = await createItem({ externalId: "TVMAZE:169", mediaType: "SERIES", title: "Serie" });
    expect(item.externalId).toBe("TVMAZE:169");
    expect(item.autoSync).toBe(true);

    const synced = (await post(`/${item.id}/sync`).expect(201)).body as Item;
    expect(synced.syncedAt).not.toBeNull();
    expect(synced.totalEpisodes).toBe(2);
    expect(synced.nextEpisodeLabel).toBe("Folge 2");
    expect(synced.seasons[0].episodes.map((episode) => [episode.episodeNumber, episode.title, episode.synced])).toEqual([
      [1, "Pilot", true],
      [2, "Zwei", true]
    ]);

    const list = (await request(server()).get("/api/watchlist").set(bearer(owner)).expect(200)).body as Array<Item & { id: string; seasons: Array<{ episodes: Array<{ id: string }> }> }>;
    const episodeId = list.find((entry) => entry.id === item.id)?.seasons[0].episodes[0].id;
    await request(server()).patch(`/api/watchlist/episodes/${episodeId}`).set(bearer(owner)).send({ watched: true }).expect(200);

    episodes = [...episodes, { airstamp: FUTURE, name: "Drei", number: 3, season: 1 }];
    const again = (await post(`/${item.id}/link`).send({ externalId: "TVMAZE:169" }).expect(201)).body as Item;

    expect(again.seasons[0].episodes).toHaveLength(3);
    expect(again.seasons[0].episodes[0].watched).toBe(true);
  });

  it("fills in the episodes when an entry with a link is created, without a manual refresh", async () => {
    const item = await createItem({ externalId: "TVMAZE:168", mediaType: "SERIES", title: "Sofort" });

    expect(item.syncedAt).not.toBeNull();
    expect(item.totalEpisodes).toBe(2);
    expect(item.nextEpisodeLabel).toBe("Folge 2");
    expect(item.seasons[0].episodes.map((episode) => episode.episodeNumber)).toEqual([1, 2]);
  });

  it("still creates the entry when the source is down, and leaves it for the timer", async () => {
    fetchSpy.mockImplementationOnce(() => Promise.resolve(new Response("nope", { status: 500 })));

    const item = await createItem({ externalId: "TVMAZE:167", mediaType: "SERIES", title: "Später" });

    expect(item.externalId).toBe("TVMAZE:167");
    expect(item.syncedAt).toBeNull();
    expect(item.seasons).toHaveLength(0);
  });

  it("answers a repeated sync within a minute without asking the source again", async () => {
    const item = await createItem({ externalId: "TVMAZE:170", mediaType: "SERIES", title: "Serie 2" });
    await post(`/${item.id}/sync`).expect(201);
    const calls = fetchSpy.mock.calls.length;

    await post(`/${item.id}/sync`).expect(201);

    expect(fetchSpy.mock.calls.length).toBe(calls);
  });

  it("rejects a sync without a link, a source of the wrong type and a malformed id", async () => {
    const plain = await createItem({ mediaType: "SERIES", title: "Ohne" });

    await post(`/${plain.id}/sync`).expect(400);
    await post(`/${plain.id}/link`).send({ externalId: "ANILIST:21" }).expect(400);
    await post(`/${plain.id}/link`).send({ externalId: "nonsense" }).expect(400);
    await post("").send({ externalId: "IMDB:tt0111161", mediaType: "ANIME", title: "Falsch" }).expect(400);
  });

  it("never lets another user link or sync an entry", async () => {
    const item = await createItem({ externalId: "TVMAZE:171", mediaType: "SERIES", title: "Privat" });

    await post(`/${item.id}/sync`, stranger).expect(404);
    await post(`/${item.id}/link`, stranger).send({ externalId: "TVMAZE:1" }).expect(404);
  });

  it("answers 502 when the source is down", async () => {
    fetchSpy.mockImplementationOnce(() => Promise.resolve(new Response("nope", { status: 500 })));
    const item = await createItem({ externalId: "TVMAZE:172", mediaType: "SERIES", title: "Kaputt" });
    fetchSpy.mockImplementationOnce(() => Promise.resolve(new Response("nope", { status: 500 })));

    await post(`/${item.id}/sync`).expect(502);
  });

  it("switches the automatic sync off through PATCH", async () => {
    const item = await createItem({ externalId: "TVMAZE:173", mediaType: "SERIES", title: "Manuell" });
    const updated = await request(server()).patch(`/api/watchlist/${item.id}`).set(bearer(owner)).send({ autoSync: false }).expect(200);

    expect((updated.body as Item).autoSync).toBe(false);
  });
});
