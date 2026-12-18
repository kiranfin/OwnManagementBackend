// The Minecraft "Server List Ping" (protocol since 1.7) as pure functions on buffers and text, so the parts that
// are easy to get wrong can be tested without a server. The socket handling is in `check-minecraft.ts`.

const MAX_VARINT_BYTES = 5;
const SEGMENT_BITS = 0x7f;
const CONTINUE_BIT = 0x80;
const MAX_SAMPLE_NAMES = 12;
const MAX_NAME_LENGTH = 32;
const MAX_MOTD_LENGTH = 120;
const MAX_VERSION_LENGTH = 60;
const FORMATTING_CODE = /§./g;

export type MinecraftStatus = {
  players: { online: number; max: number; sample: string[] };
  version: string | null;
  motd: string | null;
};

export function encodeVarInt(value: number): Buffer {
  const bytes: number[] = [];
  // Negative numbers (the protocol version -1) are sent as their 32 bit two's complement.
  let rest = value >>> 0;

  do {
    const next = rest & SEGMENT_BITS;
    rest >>>= 7;
    bytes.push(rest === 0 ? next : next | CONTINUE_BIT);
  } while (rest !== 0);

  return Buffer.from(bytes);
}

/** Reads a VarInt at `offset`. Null when the buffer ends inside it, an error when it is longer than five bytes. */
export function decodeVarInt(buffer: Buffer, offset = 0): { value: number; size: number } | null {
  let value = 0;

  for (let index = 0; index < MAX_VARINT_BYTES; index += 1) {
    if (offset + index >= buffer.length) return null;

    const byte = buffer[offset + index];
    value |= (byte & SEGMENT_BITS) << (7 * index);

    if ((byte & CONTINUE_BIT) === 0) return { size: index + 1, value };
  }

  throw new Error("VarInt is too long");
}

function encodeString(text: string): Buffer {
  const bytes = Buffer.from(text, "utf8");
  return Buffer.concat([encodeVarInt(bytes.length), bytes]);
}

function framePacket(id: number, payload: Buffer): Buffer {
  const body = Buffer.concat([encodeVarInt(id), payload]);
  return Buffer.concat([encodeVarInt(body.length), body]);
}

/** Handshake (next state "status") followed by the empty status request, both go out in one write. */
export function buildStatusRequest(host: string, port: number): Buffer {
  const portBytes = Buffer.alloc(2);
  portBytes.writeUInt16BE(port);

  const handshake = framePacket(0, Buffer.concat([encodeVarInt(-1), encodeString(host), portBytes, encodeVarInt(1)]));
  return Buffer.concat([handshake, framePacket(0, Buffer.alloc(0))]);
}

export type StatusFrame =
  | { state: "incomplete" }
  | { state: "invalid" }
  | { state: "complete"; json: string };

/** Looks at what arrived so far: a whole status answer, not enough yet, or something that is no status answer. */
export function readStatusFrame(buffer: Buffer, maxBytes: number): StatusFrame {
  try {
    const length = decodeVarInt(buffer);
    if (!length) return { state: "incomplete" };
    if (length.value <= 0 || length.value > maxBytes) return { state: "invalid" };

    const id = decodeVarInt(buffer, length.size);
    if (!id) return { state: "incomplete" };
    if (id.value !== 0) return { state: "invalid" };

    const text = decodeVarInt(buffer, length.size + id.size);
    if (!text) return { state: "incomplete" };

    const start = length.size + id.size + text.size;
    if (text.value < 0 || text.value > length.value) return { state: "invalid" };
    if (buffer.length < start + text.value) return { state: "incomplete" };

    return { json: buffer.subarray(start, start + text.value).toString("utf8"), state: "complete" };
  } catch {
    return { state: "invalid" };
  }
}

/** Reads the JSON of a status answer. Null when it is not one (no players and no version). */
export function parseStatus(json: string): MinecraftStatus | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }

  if (!isRecord(parsed) || !isRecord(parsed.players)) return null;

  const { max, online, sample } = parsed.players;
  if (typeof online !== "number" || typeof max !== "number") return null;

  const version = isRecord(parsed.version) && typeof parsed.version.name === "string" ? clean(parsed.version.name, MAX_VERSION_LENGTH) : null;
  const motd = clean(flattenMotd(parsed.description), MAX_MOTD_LENGTH);

  return { motd: motd || null, players: { max, online, sample: sampleNames(sample) }, version: version || null };
}

/** The server description is a plain string or a chat component: `text` plus nested `extra` parts. Colour codes are dropped. */
export function flattenMotd(description: unknown): string {
  if (typeof description === "string") return description;
  if (!isRecord(description)) return "";

  const own = typeof description.text === "string" ? description.text : "";
  const extra = Array.isArray(description.extra) ? description.extra.map(flattenMotd).join("") : "";
  return own + extra;
}

function sampleNames(sample: unknown): string[] {
  if (!Array.isArray(sample)) return [];

  return sample
    .map((entry) => (isRecord(entry) && typeof entry.name === "string" ? clean(entry.name, MAX_NAME_LENGTH) : ""))
    .filter(Boolean)
    .slice(0, MAX_SAMPLE_NAMES);
}

/** Without colour codes and line breaks, shortened. */
function clean(text: string, maxLength: number) {
  return text.replace(FORMATTING_CODE, "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
