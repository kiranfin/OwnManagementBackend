/** A response body was larger than the limit of the caller. */
export class BodyTooLargeError extends Error {}

/**
 * Reads a response body as a stream and stops as soon as it is larger than `maxBytes`, so an outside server cannot fill
 * the memory. Returns null for an answer without a body.
 */
export async function readTextLimited(response: Response, maxBytes: number): Promise<string | null> {
  const reader = response.body?.getReader() as ReadableStreamDefaultReader<Uint8Array> | undefined;
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;

    size += value.byteLength;

    if (size > maxBytes) {
      await reader.cancel();
      throw new BodyTooLargeError();
    }

    chunks.push(value);
  }

  return Buffer.concat(chunks).toString("utf8");
}
