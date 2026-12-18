import { parseAuthMessage } from "./live-protocol";

describe("parseAuthMessage", () => {
  it("returns the token of an auth message", () => {
    expect(parseAuthMessage('{"type":"auth","token":"abc.def.ghi"}')).toBe("abc.def.ghi");
  });

  it("rejects anything else", () => {
    for (const raw of [null, 5, "", "not json", "null", "[]", '{"type":"hello"}', '{"type":"auth"}', '{"type":"auth","token":""}', '{"type":"auth","token":5}']) {
      expect(parseAuthMessage(raw)).toBeNull();
    }
  });
});
