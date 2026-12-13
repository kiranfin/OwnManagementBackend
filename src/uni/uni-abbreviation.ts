import { UniColor } from "@prisma/client";

const STOP_WORDS = new Set(["und", "in", "der", "die", "das", "für", "of", "and"]);
const NOTES = /\([^)]*\)|\[[^\]]*\]/g;
const WORD_PARTS = /[\p{L}\p{N}]+/gu;
const NON_LETTERS = /[^\p{L}]/gu;
const MAX_LENGTH = 4;
const FALLBACK = "UNI";

/** Colors in the order new courses get them, so neighbours in the week look different. */
const COLOR_ORDER: UniColor[] = ["BLUE", "PLUM", "AMBER", "TEAL", "RED", "STONE", "GREEN"];

/**
 * First letters of the words and hyphen parts of a course title, at most four, upper case. Notes in brackets and small
 * words are skipped. It is a starting point the user edits, so `Komplexitätstheorie und Algorithmik` gives `KA`.
 */
export function defaultAbbreviation(title: string): string {
  const parts = title.replace(NOTES, " ").match(WORD_PARTS) ?? [];
  const letters = parts
    .filter((part) => !STOP_WORDS.has(part.toLowerCase()))
    .map((part) => Array.from(part)[0].toUpperCase());
  const abbreviation = letters.slice(0, MAX_LENGTH).join("");

  return abbreviation || title.replace(NON_LETTERS, "").slice(0, MAX_LENGTH).toUpperCase() || FALLBACK;
}

/** Color of the n-th course of a user (0 based), round robin. */
export function colorForCourse(index: number): UniColor {
  return COLOR_ORDER[index % COLOR_ORDER.length];
}
