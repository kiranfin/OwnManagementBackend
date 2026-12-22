/** Why Study could not be read. The code is stored, the German text is shown in the app. */
export const STUDY_ERRORS = {
  invalid: "Die Adresse antwortet nicht wie KiranfinStudy",
  outdated: "KiranfinStudy ist neuer als dieser Server, bitte aktualisiere das Backend",
  rate_limited: "KiranfinStudy hat zu viele Versuche abgelehnt, bitte warte etwas",
  unauthorized: "KiranfinStudy lehnt den Schlüssel ab",
  unreachable: "KiranfinStudy ist nicht erreichbar"
} as const;

export type StudyErrorCode = keyof typeof STUDY_ERRORS;

export class StudyError extends Error {
  constructor(readonly code: StudyErrorCode) {
    super(STUDY_ERRORS[code]);
  }
}
