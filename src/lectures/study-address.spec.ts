import { parseAllowedHosts, studyAddress } from "./study-address";

const rules = { allowedHosts: parseAllowedHosts(" Study.example.com , localhost:3100,"), production: true };

describe("studyAddress", () => {
  it("accepts a listed https address and drops the trailing slash", () => {
    expect(studyAddress(" https://study.example.com/ ", rules)).toBe("https://study.example.com");
    expect(studyAddress("https://STUDY.example.com/app/study//", rules)).toBe("https://study.example.com/app/study");
  });

  it.each([
    "https://evil.example.com",
    "https://study.example.com.evil.com",
    "https://study.example.com:8443",
    "http://study.example.com",
    "https://user:pass@study.example.com",
    "https://study.example.com/?a=1",
    "https://study.example.com/#top",
    "ftp://study.example.com",
    "study.example.com"
  ])("refuses %s", (input) => {
    expect(() => studyAddress(input, rules)).toThrow();
  });

  it("allows http and a listed port outside production", () => {
    expect(studyAddress("http://localhost:3100", { ...rules, production: false })).toBe("http://localhost:3100");
  });

  it("says that nobody can connect without a list", () => {
    expect(() => studyAddress("https://study.example.com", { allowedHosts: [], production: true })).toThrow("STUDY_ALLOWED_HOSTS");
  });
});
