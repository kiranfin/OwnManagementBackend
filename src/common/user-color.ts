/** Any color picked in the app, as `#RRGGBB`. */
export type HexColor = `#${string}`;

/** Matches one of the named colors or a picked `#RRGGBB` one. */
export function userColorPattern(names: readonly string[]): RegExp {
  return new RegExp(`^(${names.join("|")}|#[0-9A-Fa-f]{6})$`);
}
