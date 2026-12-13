import { SourceSchedule } from "../lookup/lookup.types";
import { ExistingSeason, mergeSchedule } from "./watch-sync.merge";

const NOW = new Date("2030-01-10T12:00:00Z");
const at = (value: string) => new Date(`${value}T20:00:00Z`);
const schedule = (...episodes: SourceSchedule["episodes"]): SourceSchedule => ({ episodes, releaseDate: null, totalEpisodes: episodes.length });
const episode = (season: number, number: number, airsAt: Date | null, title: string | null = `E${number}`) => ({ airsAt, number, season, title });
const stored = (episodeNumber: number, overrides: Partial<ExistingSeason["episodes"][number]> = {}): ExistingSeason["episodes"][number] => ({
  episodeNumber,
  id: `ep-${episodeNumber}`,
  releaseDate: null,
  synced: true,
  title: `E${episodeNumber}`,
  ...overrides
});
const season = (seasonNumber: number, episodes: ExistingSeason["episodes"]): ExistingSeason => ({ episodes, id: `s-${seasonNumber}`, seasonNumber });

describe("mergeSchedule", () => {
  it("creates missing seasons and episodes with the source's title and date", () => {
    const changes = mergeSchedule([], schedule(episode(1, 1, at("2030-01-01")), episode(1, 2, at("2030-01-15"), null)), NOW);

    expect(changes.newSeasons).toEqual([{ releaseDate: at("2030-01-01"), seasonNumber: 1 }]);
    expect(changes.create).toEqual([
      { episodeNumber: 1, releaseDate: at("2030-01-01"), seasonNumber: 1, title: "E1" },
      { episodeNumber: 2, releaseDate: at("2030-01-15"), seasonNumber: 1, title: "Episode 2" }
    ]);
  });

  it("updates title and date of synced episodes only", () => {
    const existing = [season(1, [stored(1, { releaseDate: at("2030-01-14") }), stored(2, { synced: false, title: "Mein Titel" })])];
    const changes = mergeSchedule(existing, schedule(episode(1, 1, at("2030-01-16"), "Neu"), episode(1, 2, at("2030-01-23"), "Quelle")), NOW);

    expect(changes.update).toEqual([{ id: "ep-1", releaseDate: at("2030-01-16"), title: "Neu" }]);
    expect(changes.create).toHaveLength(0);
  });

  it("leaves an unchanged episode alone and keeps a date the source no longer sends", () => {
    const existing = [season(1, [stored(1, { releaseDate: at("2030-01-14") })])];

    expect(mergeSchedule(existing, schedule(episode(1, 1, at("2030-01-14"))), NOW).update).toEqual([]);
    expect(mergeSchedule(existing, schedule(episode(1, 1, null, null)), NOW).update).toEqual([]);
  });

  it("never deletes episodes the source does not list", () => {
    const existing = [season(1, [stored(1), stored(9, { synced: false })])];
    const changes = mergeSchedule(existing, schedule(episode(1, 1, null)), NOW);

    expect(changes).toMatchObject({ create: [], update: [] });
  });

  it("adds no new season when the season already exists", () => {
    const changes = mergeSchedule([season(1, [stored(1)])], schedule(episode(1, 1, null), episode(1, 2, at("2030-02-01"))), NOW);

    expect(changes.newSeasons).toEqual([]);
    expect(changes.create).toHaveLength(1);
  });

  it("finds the next episode after now and names the season only when there are several", () => {
    const single = mergeSchedule([], schedule(episode(1, 1, at("2030-01-01")), episode(1, 2, at("2030-01-17")), episode(1, 3, at("2030-01-24"))), NOW);
    expect(single.next).toEqual({ at: at("2030-01-17"), label: "Folge 2" });

    const several = mergeSchedule([], schedule(episode(1, 8, at("2029-12-01")), episode(2, 1, at("2030-02-01"))), NOW);
    expect(several.next).toEqual({ at: at("2030-02-01"), label: "Staffel 2, Folge 1" });
  });

  it("has no next episode when everything aired", () => {
    expect(mergeSchedule([], schedule(episode(1, 1, at("2030-01-01"))), NOW).next).toBeNull();
  });

  it("counts dates of manual episodes for the next episode", () => {
    const existing = [season(1, [stored(1, { releaseDate: at("2030-01-12"), synced: false })])];

    expect(mergeSchedule(existing, schedule(episode(1, 2, at("2030-01-19"))), NOW).next?.label).toBe("Folge 1");
  });
});
