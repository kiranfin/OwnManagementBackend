import { buildStatusRequest, decodeVarInt, encodeVarInt, flattenMotd, parseStatus, readStatusFrame } from "./minecraft-protocol";

/** What a PaperSpigot 1.8.8 server answers, recorded and shortened. */
const PAPER_18 =
  '{"description":"§aKiran §7survival\\n§eWelcome","players":{"max":20,"online":2,"sample":[{"id":"1","name":"§bAlex"},{"id":"2","name":"Steve"}]},"version":{"name":"PaperSpigot 1.8.8","protocol":47}}';

/** A 1.20 server describes itself as a chat component. */
const PAPER_120 = JSON.stringify({
  description: { extra: [{ color: "gold", text: "Hello " }, { bold: true, text: "World" }, "!"], text: "" },
  players: { max: 100, online: 0 },
  version: { name: "Paper 1.20.4", protocol: 765 }
});

describe("VarInt", () => {
  it("round trips small, large and negative numbers", () => {
    for (const value of [0, 1, 127, 128, 255, 25565, 2097151, 2147483647, -1]) {
      const encoded = encodeVarInt(value);
      expect(decodeVarInt(encoded)).toEqual({ size: encoded.length, value });
    }
  });

  it("encodes the examples of the protocol description", () => {
    expect([...encodeVarInt(128)]).toEqual([0x80, 0x01]);
    expect([...encodeVarInt(-1)]).toEqual([0xff, 0xff, 0xff, 0xff, 0x0f]);
  });

  it("waits for more bytes and rejects a number that never ends", () => {
    expect(decodeVarInt(Buffer.from([0x80]))).toBeNull();
    expect(() => decodeVarInt(Buffer.from([0x80, 0x80, 0x80, 0x80, 0x80, 0x01]))).toThrow();
  });
});

describe("buildStatusRequest", () => {
  it("sends the handshake with next state 1 and then the empty status request", () => {
    const request = buildStatusRequest("mc.example.com", 25565);
    const handshakeLength = request[0];

    expect(request.subarray(1, 2)).toEqual(Buffer.from([0x00]));
    expect(request.subarray(2, 7)).toEqual(Buffer.from([0xff, 0xff, 0xff, 0xff, 0x0f]));
    expect(request.readUInt16BE(1 + handshakeLength - 3)).toBe(25565);
    expect(request[handshakeLength]).toBe(0x01);
    expect([...request.subarray(handshakeLength + 1)]).toEqual([0x01, 0x00]);
  });
});

describe("readStatusFrame", () => {
  const frame = (json: string) => {
    const text = Buffer.from(json, "utf8");
    const body = Buffer.concat([encodeVarInt(0), encodeVarInt(text.length), text]);
    return Buffer.concat([encodeVarInt(body.length), body]);
  };

  it("returns the json once the whole answer arrived", () => {
    const answer = frame(PAPER_18);

    expect(readStatusFrame(answer.subarray(0, 10), 1000000).state).toBe("incomplete");
    expect(readStatusFrame(answer, 1000000)).toEqual({ json: PAPER_18, state: "complete" });
  });

  it("rejects an HTTP answer and oversize frames", () => {
    expect(readStatusFrame(Buffer.from("HTTP/1.1 400 Bad Request\r\n"), 1000000).state).toBe("invalid");
    expect(readStatusFrame(frame(PAPER_18), 10).state).toBe("invalid");
  });
});

describe("parseStatus", () => {
  it("reads a PaperSpigot 1.8 answer and strips colour codes", () => {
    expect(parseStatus(PAPER_18)).toEqual({
      motd: "Kiran survival Welcome",
      players: { max: 20, online: 2, sample: ["Alex", "Steve"] },
      version: "PaperSpigot 1.8.8"
    });
  });

  it("flattens the chat component of a 1.20 answer", () => {
    expect(parseStatus(PAPER_120)).toEqual({ motd: "Hello World!", players: { max: 100, online: 0, sample: [] }, version: "Paper 1.20.4" });
  });

  it("limits the player sample", () => {
    const sample = Array.from({ length: 30 }, (_, index) => ({ id: String(index), name: `p${index}` }));
    const status = parseStatus(JSON.stringify({ players: { max: 50, online: 30, sample } }));

    expect(status?.players.sample).toHaveLength(12);
  });

  it("returns null for json that is no status answer", () => {
    expect(parseStatus("not json")).toBeNull();
    expect(parseStatus('{"hello":"world"}')).toBeNull();
    expect(parseStatus('{"players":{"online":"x","max":1}}')).toBeNull();
  });
});

describe("flattenMotd", () => {
  it("handles strings, components and nonsense", () => {
    expect(flattenMotd("plain")).toBe("plain");
    expect(flattenMotd({ extra: [{ text: "b" }], text: "a" })).toBe("ab");
    expect(flattenMotd(42)).toBe("");
  });
});
