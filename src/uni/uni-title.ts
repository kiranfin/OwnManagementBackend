const EXAM_MARKER = /\(\s*prüfung\s*\)/g;
const BRACKETS = /\[[^\]]*\]/g;
const LECTURE_NOTE = /\(\s*vorlesung[^)]*\)/g;
const NON_WORD = /[^\p{L}\p{N}]+/gu;

/**
 * Title in a form that C@MPUS and ILIAS spellings of the same course share: lower case, without the exam marker,
 * `[Vorlesung]` style tags and `(Vorlesung und Übung)` notes, punctuation turned into single spaces.
 */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(EXAM_MARKER, " ")
    .replace(BRACKETS, " ")
    .replace(LECTURE_NOTE, " ")
    .replace(NON_WORD, " ")
    .trim();
}
