import { pickColor, pickShort, providerFromHints } from "./server-naming";

describe("server naming", () => {
  it("picks the first two letters, then more, and never one that is taken", () => {
    expect(pickShort("kiranfin", [])).toBe("KI");
    expect(pickShort("kiranfin", ["ki"])).toBe("KIR");
    expect(pickShort("kiranfin", ["KI", "KIR"])).toBe("KI2");
    expect(pickShort("web-server", ["WE", "WEB"])).toBe("WS");
  });

  it("works for names without letters", () => {
    expect(pickShort("---", [])).toBe("S2");
    expect(pickShort("42", [])).toBe("42");
  });

  it("uses every color before one repeats", () => {
    expect(pickColor([])).toBe("blue");
    expect(pickColor(["blue"])).toBe("teal");
    expect(pickColor(["blue", "teal", "plum", "amber", "green", "red", "stone"])).toBe("blue");
    expect(pickColor(["blue", "teal", "plum", "amber", "green", "red", "stone", "blue"])).toBe("teal");
  });

  it("recognises providers from the DMI strings and the Raspberry Pi model", () => {
    expect(providerFromHints("Hetzner", "vServer")).toBe("Hetzner");
    expect(providerFromHints("Amazon EC2", "t3.micro")).toBe("AWS");
    expect(providerFromHints(null, "Raspberry Pi 4 Model B Rev 1.4")).toBe("Raspberry Pi");
    expect(providerFromHints("Dell Inc.", "PowerEdge")).toBeNull();
    expect(providerFromHints(null, null)).toBeNull();
  });
});
