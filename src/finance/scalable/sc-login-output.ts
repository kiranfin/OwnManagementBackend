export type LoginPrompt = { code: string | null; url: string };

const URL_PATTERN = /https:\/\/[^\s"'<>)]+/i;
const CODE_PATTERN = /\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/;
const LABELLED_CODE_PATTERN = /code[^A-Za-z0-9\n]{1,6}([A-Z0-9][A-Z0-9-]{3,15})/i;

/**
 * Reads the device code login prompt of `sc login`: the address to open and the code to type there. The CLI
 * prints it for a human, so the match is loose: the first https address, and a code either labelled "code" or
 * shaped like `ABCD-EFGH`. Some servers put the code into the address already, then it is returned as `null`.
 */
export function parseLoginPrompt(output: string): LoginPrompt | null {
  const url = URL_PATTERN.exec(output)?.[0].replace(/[.,;]+$/, "");

  if (!url) return null;

  const code = CODE_PATTERN.exec(output)?.[1] ?? LABELLED_CODE_PATTERN.exec(output)?.[1] ?? null;

  return { code, url };
}
