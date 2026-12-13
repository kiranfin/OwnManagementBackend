import { LookupGenre } from "./lookup.types";

/** English genre words of all sources mapped to the German names used in the app. */
export const GENRE_DE: Record<string, string> = {
  action: "Action",
  adult: "Erwachsene",
  adventure: "Abenteuer",
  animated: "Animation",
  animation: "Animation",
  anime: "Anime",
  biographical: "Biografie",
  biography: "Biografie",
  children: "Kinder",
  "children's": "Kinder",
  comedy: "Komödie",
  crime: "Krimi",
  diy: "Heimwerken",
  documentary: "Dokumentation",
  drama: "Drama",
  ecchi: "Ecchi",
  espionage: "Spionage",
  family: "Familie",
  fantasy: "Fantasy",
  food: "Kochen",
  heist: "Heist",
  historical: "Historie",
  history: "Historie",
  horror: "Horror",
  legal: "Justiz",
  "mahou shoujo": "Mahou Shoujo",
  martial: "Kampfkunst",
  mecha: "Mecha",
  medical: "Medizin",
  music: "Musik",
  musical: "Musical",
  mystery: "Mystery",
  nature: "Natur",
  psychological: "Psycho",
  romance: "Romantik",
  romantic: "Romantik",
  satire: "Satire",
  "sci-fi": "Science-Fiction",
  "science fiction": "Science-Fiction",
  "science-fiction": "Science-Fiction",
  "slice of life": "Slice of Life",
  sport: "Sport",
  sports: "Sport",
  spy: "Spionage",
  superhero: "Superhelden",
  supernatural: "Übernatürlich",
  thriller: "Thriller",
  travel: "Reisen",
  war: "Krieg",
  western: "Western"
};

/** Anime genres that are never suggested. */
const HIDDEN_GENRES = new Set(["hentai"]);

/** Genres from TVMaze and AniList. Unknown ones are kept with their English name. */
export function sourceGenres(genres: string[] | undefined): LookupGenre[] {
  const result: LookupGenre[] = [];
  for (const genre of genres ?? []) {
    const en = genre.trim();
    if (!en || HIDDEN_GENRES.has(en.toLowerCase())) continue;
    const de = GENRE_DE[en.toLowerCase()] ?? en;
    if (!result.some((entry) => entry.de === de)) result.push({ de, en });
  }
  return result;
}

/**
 * Wikidata names genres like "science fiction film" or "romantic comedy film".
 * Known words are translated, labels that only mean something to film scholars ("epic film") are dropped.
 */
export function wikidataGenres(label: string): LookupGenre[] {
  const cleaned = label.toLowerCase().replace(/\b(feature )?film\b/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const whole = GENRE_DE[cleaned];
  if (whole) return [{ de: whole, en: capitalize(cleaned) }];

  return cleaned
    .split(/[\s-]+/)
    .filter((word) => GENRE_DE[word])
    .map((word) => ({ de: GENRE_DE[word], en: capitalize(word) }));
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

