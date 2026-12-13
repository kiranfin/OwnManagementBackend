import { urlHint, validateFeedUrl } from "./uni-feed.validation";

const CAMPUS = "https://campus.uni-stuttgart.de/cusonline/ical?token=abc123";
const ILIAS = "https://ilias3.uni-stuttgart.de/calendar.php?client_id=Uni_Stuttgart&token=abcd1234a3f9";

describe("validateFeedUrl", () => {
  it("accepts a link to the host of the source", () => {
    expect(validateFeedUrl("CAMPUS", ` ${CAMPUS} `)).toBe(CAMPUS);
    expect(validateFeedUrl("ILIAS", ILIAS)).toBe(ILIAS);
  });

  it.each([
    ["a foreign host", "https://evil.example.org/calendar.php?token=x"],
    ["a host that only starts like it", "https://campus.uni-stuttgart.de.evil.example.org/x"],
    ["plain http", "http://campus.uni-stuttgart.de/x"],
    ["credentials in the URL", "https://user:pw@campus.uni-stuttgart.de/x"],
    ["no URL at all", "hallo"]
  ])("rejects %s for C@MPUS", (_name, url) => {
    expect(() => validateFeedUrl("CAMPUS", url)).toThrow("Das ist kein C@MPUS Kalender Link");
  });

  it("rejects an ILIAS link without the calendar path or the token", () => {
    expect(() => validateFeedUrl("ILIAS", "https://ilias3.uni-stuttgart.de/ilias.php?token=abc")).toThrow("Das ist kein ILIAS Kalender Link");
    expect(() => validateFeedUrl("ILIAS", "https://ilias3.uni-stuttgart.de/calendar.php?client_id=x")).toThrow("Das ist kein ILIAS Kalender Link");
  });

  it("does not take the C@MPUS link for ILIAS and the other way round", () => {
    expect(() => validateFeedUrl("ILIAS", CAMPUS)).toThrow();
    expect(() => validateFeedUrl("CAMPUS", ILIAS)).toThrow();
  });
});

describe("urlHint", () => {
  it("shows only the last four characters", () => {
    expect(urlHint(ILIAS)).toBe("…a3f9");
  });
});
