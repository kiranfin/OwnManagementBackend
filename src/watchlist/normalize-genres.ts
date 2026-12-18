/** Trims genre names, drops empty ones and duplicates (ignoring case). */
export function normalizeGenres(genres: string[] | undefined) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const genre of genres ?? []) {
    const name = genre.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    result.push(name);
  }

  return result;
}
