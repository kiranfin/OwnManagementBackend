import { checkBankUrlSyntax, isPrivateAddress } from "./bank-url";

describe("checkBankUrlSyntax", () => {
  it("accepts a https bank address", () => {
    expect(checkBankUrlSyntax("https://banking-bw.s-fints-pt-bw.de/fints30")?.hostname).toBe("banking-bw.s-fints-pt-bw.de");
  });

  it.each(["http://bank.example.de/fints", "ftp://bank.example.de", "https://localhost/fints", "https://127.0.0.1/fints", "https://[::1]/fints", "https://user:pw@bank.example.de/", "https://printer.local/x", "https://intranet/x", "not a url"])(
    "rejects %s",
    (value) => {
      expect(checkBankUrlSyntax(value)).toBeNull();
    }
  );
});

describe("isPrivateAddress", () => {
  it.each(["10.0.0.5", "127.0.0.1", "192.168.1.20", "172.16.4.1", "169.254.1.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.1.1.1"])("flags %s", (value) => {
    expect(isPrivateAddress(value)).toBe(true);
  });

  it.each(["8.8.8.8", "172.32.0.1", "193.168.0.1", "2001:db8::1"])("lets %s through", (value) => {
    expect(isPrivateAddress(value)).toBe(false);
  });
});
