import { nameFromHostname, pickColor, pickShort, providerFromHints } from "./server-naming";

describe("server naming", () => {
  it("takes the host name without its domain", () => {
    expect(nameFromHostname("kiranfin", 1)).toBe("kiranfin");
    expect(nameFromHostname("web-1.example.com", 1)).toBe("web-1");
  });

  it("falls back to a numbered name", () => {
    expect(nameFromHostname(null, 3)).toBe("Server 3");
    expect(nameFromHostname("  ", 2)).toBe("Server 2");
    expect(nameFromHostname(".local", 2)).toBe("Server 2");
  });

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
