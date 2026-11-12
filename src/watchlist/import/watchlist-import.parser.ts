import { MediaType, WatchStatus } from "@prisma/client";
import { strFromU8, unzipSync } from "fflate";

export type ParsedWatchItem = {
  coverUrl?: string;
  genres?: string[];
  mediaType?: MediaType;
  notes?: string;
  platform?: string;
  progress?: number;
  rating?: number;
  releaseDate?: string;
  status: WatchStatus;
  title: string;
  totalEpisodes?: number;
};

const MAX_ITEMS = 2000;
const MAX_ZIP_DEPTH = 2;
const MAX_ENTRY_BYTES = 20 * 1024 * 1024;

export class WatchlistImportError extends Error {}

/**
 * Reads a watchlist export. Supported: the Notion export zip (also nested zips), a single CSV
 * database export from Notion, or a JSON file with a list of items.
 */
export function parseWatchlistImport(buffer: Buffer, filename: string): ParsedWatchItem[] {
  const lowerName = filename.toLowerCase();
  const isZip = buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;

  let items: ParsedWatchItem[];

  if (isZip) {
    const { covers, items: zipItems } = parseZip(buffer, 0);
    items = zipItems.map((item) => ({ ...item, coverUrl: item.coverUrl ?? covers.get(item.title.toLowerCase()) }));
  } else if (lowerName.endsWith(".json") || startsWithJson(buffer)) {
    items = parseJson(buffer);
  } else {
    items = parseCsv(decodeText(buffer), false);
  }

  if (items.length === 0) {
    throw new WatchlistImportError("In der Datei wurden keine Einträge gefunden");
  }

  return items.slice(0, MAX_ITEMS);
}

function startsWithJson(buffer: Buffer) {
  const head = decodeText(buffer.subarray(0, 64)).trimStart();
  return head.startsWith("[") || head.startsWith("{");
}

function decodeText(data: Uint8Array) {
  const text = strFromU8(data);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

type ZipContent = {
  /** Cover links read from the page files, by lowercase title. */
  covers: Map<string, string>;
  items: ParsedWatchItem[];
};

function parseZip(buffer: Uint8Array, depth: number): ZipContent {
  let entries: Record<string, Uint8Array>;

  try {
    entries = unzipSync(buffer, {
      filter: (file) => file.originalSize <= MAX_ENTRY_BYTES && /\.(csv|zip|md)$/i.test(file.name) && !file.name.includes("__MACOSX")
    });
  } catch {
    throw new WatchlistImportError("Die ZIP Datei konnte nicht gelesen werden");
  }

  const merged: ParsedWatchItem[] = [];
  const covers = new Map<string, string>();

  for (const [name, data] of Object.entries(entries)) {
    if (/\.zip$/i.test(name)) {
      if (depth < MAX_ZIP_DEPTH) {
        const nested = parseZip(data, depth + 1);
        merged.push(...nested.items);
        nested.covers.forEach((url, title) => covers.set(title, url));
      }
      continue;
    }

    if (/\.md$/i.test(name)) {
      const cover = readPageCover(decodeText(data));
      if (cover) covers.set(cover.title.toLowerCase(), cover.url);
      continue;
    }

    merged.push(...parseCsv(decodeText(data), true));
  }

  return { covers, items: mergeByTitle(merged) };
}

/** A Notion page file starts with "# Title" and lists its properties, e.g. "Cover Photo: https://...". */
function readPageCover(text: string) {
  const title = /^#\s+(.+)$/m.exec(text)?.[1]?.trim();
  const url = /^Cover Photo:\s*(\S+)\s*$/m.exec(text)?.[1];
  const cover = parseHttpUrl(url);

  return title && cover ? { title, url: cover } : null;
}

function parseHttpUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2000) return undefined;

  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Notion exports the same database several times (views, "_all" copies), so equal titles are merged. */
function mergeByTitle(items: ParsedWatchItem[]) {
  const byTitle = new Map<string, ParsedWatchItem>();

  for (const item of items) {
    const key = item.title.toLowerCase();
    const existing = byTitle.get(key);

    if (!existing) {
      byTitle.set(key, { ...item });
      continue;
    }

    existing.notes ??= item.notes;
    existing.genres ??= item.genres;
    existing.coverUrl ??= item.coverUrl;
    existing.rating ??= item.rating;
    existing.platform ??= item.platform;
    if (existing.status === "PLANNED" && item.status !== "PLANNED") existing.status = item.status;
  }

  return [...byTitle.values()];
}

function parseJson(buffer: Buffer): ParsedWatchItem[] {
  let data: unknown;

  try {
    data = JSON.parse(decodeText(buffer));
  } catch {
    throw new WatchlistImportError("Die JSON Datei ist kein gültiges JSON");
  }

  const list = Array.isArray(data) ? data : isRecord(data) && Array.isArray(data.items) ? data.items : null;
  if (!list) throw new WatchlistImportError("Die JSON Datei muss eine Liste von Einträgen enthalten");

  const items: ParsedWatchItem[] = [];

  for (const entry of list) {
    if (!isRecord(entry)) continue;

    const title = cleanTitle(entry.title ?? entry.name);
    if (!title) continue;

    items.push({
      coverUrl: parseHttpUrl(entry.coverUrl ?? entry.cover),
      genres: parseGenreList(entry.genres),
      mediaType: parseMediaType(entry.mediaType ?? entry.type),
      notes: optionalText(entry.notes, 2000),
      platform: optionalText(entry.platform, 80),
      progress: optionalInt(entry.progress, 0),
      rating: parseRating(entry.rating),
      releaseDate: parseIsoDate(entry.releaseDate),
      status: parseStatus(entry.status),
      title,
      totalEpisodes: optionalInt(entry.totalEpisodes, 1)
    });
  }

  return mergeByTitle(items);
}

const COLUMN_ALIASES = {
  finished: ["date finished", "finished", "fertig am", "abgeschlossen"],
  genres: ["genres", "genre"],
  notes: ["notes", "notizen", "notiz"],
  platform: ["platform", "plattform"],
  rating: ["rating", "bewertung"],
  status: ["status"],
  title: ["title", "titel", "name"]
} as const;

/**
 * Reads one Notion database CSV. In strict mode (inside a zip) a table only counts when it has a title
 * column plus status, rating or genres, so Notion's genre counter tables are not imported as shows.
 */
function parseCsv(text: string, strict: boolean): ParsedWatchItem[] {
  const rows = readCsvRows(text);
  if (rows.length < 2) return [];

  const header = rows[0].map((cell) => cell.trim().toLowerCase());
  const column = (key: keyof typeof COLUMN_ALIASES) => header.findIndex((cell) => (COLUMN_ALIASES[key] as readonly string[]).includes(cell));

  const titleColumn = column("title");
  if (titleColumn < 0) {
    if (strict) return [];
    throw new WatchlistImportError("Die CSV braucht eine Spalte \"Title\"");
  }

  const statusColumn = column("status");
  const ratingColumn = column("rating");
  const genresColumn = column("genres");
  const finishedColumn = column("finished");
  const notesColumn = column("notes");
  const platformColumn = column("platform");

  if (strict && statusColumn < 0 && ratingColumn < 0 && genresColumn < 0) return [];

  const cell = (row: string[], index: number) => (index >= 0 ? (row[index] ?? "").trim() : "");
  const items: ParsedWatchItem[] = [];

  for (const row of rows.slice(1)) {
    const title = cleanTitle(cell(row, titleColumn));
    if (!title) continue;

    const noteLines = [
      cell(row, notesColumn),
      finishedColumn >= 0 && cell(row, finishedColumn) ? `Fertig am: ${cell(row, finishedColumn)}` : ""
    ].filter(Boolean);

    items.push({
      genres: parseGenreList(cleanGenres(cell(row, genresColumn))),
      notes: noteLines.length ? noteLines.join("\n").slice(0, 2000) : undefined,
      platform: optionalText(cell(row, platformColumn), 80),
      rating: parseRating(cell(row, ratingColumn)),
      status: parseStatus(cell(row, statusColumn)),
      title
    });
  }

  return items;
}

/** Notion writes relations as "Romance (Romance%20123.csv), Drama (Drama%20456.csv)". Keeps only the names. */
function cleanGenres(value: string) {
  return value
    .replace(/\s*\([^()]*\.(?:csv|md)\)/gi, "")
    .trim();
}

/** Accepts a list or a comma separated text. Returns undefined when there is no genre. */
function parseGenreList(value: unknown) {
  const names = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const genres = names
    .filter((name): name is string => typeof name === "string")
    .map((name) => name.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 20);

  return genres.length ? genres : undefined;
}

function readCsvRows(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(value);
      value = "";
      if (row.some((entry) => entry !== "")) rows.push(row);
      row = [];
    } else {
      value += char;
    }
  }

  row.push(value);
  if (row.some((entry) => entry !== "")) rows.push(row);

  return rows;
}

function parseStatus(value: unknown): WatchStatus {
  const status = typeof value === "string" ? value.trim().toLowerCase() : "";

  if (["watching", "in progress", "am schauen", "aktiv", "läuft"].includes(status)) return "WATCHING";
  if (["finished", "done", "completed", "fertig", "abgeschlossen", "gesehen"].includes(status)) return "COMPLETED";
  if (["waiting to continue", "paused", "on hold", "pause", "wartet"].includes(status)) return "PAUSED";
  if (["dropped", "abbruch", "abgebrochen"].includes(status)) return "DROPPED";

  return "PLANNED";
}

function parseMediaType(value: unknown): MediaType | undefined {
  const type = typeof value === "string" ? value.trim().toLowerCase() : "";

  if (["anime", "animes"].includes(type)) return "ANIME";
  if (["movie", "film", "filme", "movies"].includes(type)) return "MOVIE";
  if (["series", "serie", "serien", "show"].includes(type)) return "SERIES";

  return undefined;
}

function parseRating(value: unknown) {
  const rating = optionalInt(value, 1);
  return rating !== undefined && rating <= 10 ? rating : undefined;
}

function parseIsoDate(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function optionalInt(value: unknown, min: number) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN;
  return Number.isInteger(parsed) && parsed >= min ? parsed : undefined;
}

function optionalText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text ? text.slice(0, maxLength) : undefined;
}

function cleanTitle(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 180) : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
