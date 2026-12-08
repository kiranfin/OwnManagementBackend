import { strToU8, zipSync } from "fflate";
import { parseWatchlistImport, WatchlistImportError } from "./watchlist-import.parser";

const csv = (text: string) => Buffer.from(text, "utf8");

describe("parseWatchlistImport", () => {
  it("reads a Notion CSV with quoted cells, genres and German status names", () => {
    const items = parseWatchlistImport(
      csv(
        '﻿Name,Status,Bewertung,Genres,Notes,Date finished\r\n' +
          '"Dark, Staffel 1",Fertig,9,"Drama (Drama%201.csv), Mystery (Mystery%202.csv)","Sagt ""wow""",01.02.2026\n' +
          "Frieren,am schauen,11,,,\n"
      ),
      "export.csv"
    );

    expect(items).toEqual([
      {
        genres: ["Drama", "Mystery"],
        notes: 'Sagt "wow"\nFertig am: 01.02.2026',
        platform: undefined,
        rating: 9,
        status: "COMPLETED",
        title: "Dark, Staffel 1"
      },
      { genres: undefined, notes: undefined, platform: undefined, rating: undefined, status: "WATCHING", title: "Frieren" }
    ]);
  });

  it("needs a title column in a plain CSV", () => {
    expect(() => parseWatchlistImport(csv("Foo,Bar\n1,2\n"), "x.csv")).toThrow('Die CSV braucht eine Spalte "Title"');
  });

  it("reads a JSON list and checks every field", () => {
    const items = parseWatchlistImport(
      Buffer.from(
        JSON.stringify({
          items: [
            { cover: "javascript:alert(1)", genres: "Anime, Action", rating: 7, status: "dropped", title: "One Piece", type: "anime" },
            { name: "  ", status: "done" },
            { progress: 3, releaseDate: "2020-01-01", title: "Arcane", totalEpisodes: 9, type: "serie" }
          ]
        })
      ),
      "list.json"
    );

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ coverUrl: undefined, genres: ["Anime", "Action"], mediaType: "ANIME", rating: 7, status: "DROPPED" });
    expect(items[1]).toMatchObject({ mediaType: "SERIES", progress: 3, releaseDate: "2020-01-01T00:00:00.000Z", status: "PLANNED", totalEpisodes: 9 });
  });

  it("rejects broken JSON and empty files", () => {
    expect(() => parseWatchlistImport(Buffer.from("[oops"), "a.json")).toThrow(WatchlistImportError);
    expect(() => parseWatchlistImport(Buffer.from("[]"), "a.json")).toThrow("keine Einträge");
  });

  it("merges views of a Notion zip, skips counter tables and takes covers from the page files", () => {
    const inner = zipSync({ "Watchlist_all.csv": strToU8("Title,Status\nDark,Watching\n") });
    const zip = zipSync({
      "Genres.csv": strToU8("Name,Count\nDrama,3\n"),
      "Watchlist.csv": strToU8("Title,Status,Rating\nDark,,8\n"),
      "Watchlist/Dark.md": strToU8("# Dark\n\nCover Photo: https://img.example.com/dark.jpg\n"),
      "nested.zip": inner
    });

    const items = parseWatchlistImport(Buffer.from(zip), "Export.zip");

    expect(items).toEqual([expect.objectContaining({ coverUrl: "https://img.example.com/dark.jpg", rating: 8, status: "WATCHING", title: "Dark" })]);
  });
});
