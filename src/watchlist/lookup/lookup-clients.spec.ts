import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AniListSchedule, toAnimeSchedule } from "./anilist.client";
import { toSourceSchedule, TvMazeEpisode } from "./tvmaze.client";

const fixture = <T>(name: string) => JSON.parse(readFileSync(join(__dirname, "fixtures", name), "utf8")) as T;

type AniListFixture = {
  data: { Media: { airingSchedule: { nodes: AniListSchedule["upcoming"] }; episodes: number | null; nextAiringEpisode: AniListSchedule["nextAiringEpisode"] } };
};
const anilist = (name: string): AniListSchedule => {
  const media = fixture<AniListFixture>(name).data.Media;
  return { episodes: media.episodes, nextAiringEpisode: media.nextAiringEpisode, upcoming: media.airingSchedule.nodes };
};

describe("TVMaze schedule (real Breaking Bad episodes)", () => {
  const schedule = toSourceSchedule(fixture<TvMazeEpisode[]>("tvmaze-breaking-bad-episodes.json"));

  it("keeps season, number, title and the air time with its time zone", () => {
    expect(schedule.episodes[0]).toEqual({ airsAt: new Date("2008-01-21T03:00:00Z"), number: 1, season: 1, title: "Pilot" });
    expect(schedule.episodes[3]).toMatchObject({ number: 1, season: 2 });
  });

  it("skips specials without an episode number", () => {
    expect(schedule.episodes).toHaveLength(4);
    expect(schedule.totalEpisodes).toBe(4);
  });

  it("falls back to noon UTC of the air date when there is no air stamp", () => {
    const result = toSourceSchedule([{ airdate: "2030-05-04", airstamp: null, name: " ", number: 2, season: 1 }]);

    expect(result.episodes[0]).toEqual({ airsAt: new Date("2030-05-04T12:00:00Z"), number: 2, season: 1, title: null });
  });
});

describe("AniList schedule (real answers)", () => {
  it("lists the upcoming episodes with their date and no undated rows for a long runner", () => {
    const schedule = toAnimeSchedule(anilist("anilist-one-piece-schedule.json"));

    expect(schedule.episodes).toHaveLength(5);
    expect(schedule.episodes[0]).toEqual({ airsAt: new Date(1798985760 * 1000), number: 1181, season: 1, title: null });
    expect(schedule.totalEpisodes).toBeNull();
  });

  it("lists every episode of a finished show without a date", () => {
    const schedule = toAnimeSchedule(anilist("anilist-frieren-schedule.json"));

    expect(schedule.episodes).toHaveLength(28);
    expect(schedule.episodes.every((episode) => episode.airsAt === null && episode.season === 1)).toBe(true);
    expect(schedule.totalEpisodes).toBe(28);
  });

  it("adds the aired episodes of a running short show before the upcoming ones", () => {
    const schedule = toAnimeSchedule({
      episodes: 12,
      nextAiringEpisode: { airingAt: 1_800_000_000, episode: 4 },
      upcoming: [
        { airingAt: 1_800_604_800, episode: 5 },
        { airingAt: 1_800_000_000, episode: 4 }
      ]
    });

    expect(schedule.episodes.map((episode) => episode.number)).toEqual([1, 2, 3, 4, 5]);
    expect(schedule.episodes[2].airsAt).toBeNull();
    expect(schedule.episodes[3].airsAt).toEqual(new Date(1_800_000_000 * 1000));
  });
});
