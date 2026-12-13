import { icsTimeToDate, localInstant, parseIcs } from "./ics.parser";
import { readFixture } from "./fixtures/read-fixture";

const wrap = (body: string) => `BEGIN:VCALENDAR\nVERSION:2.0\n${body}END:VCALENDAR\n`;
const event = (lines: string) => `BEGIN:VEVENT\n${lines}END:VEVENT\n`;

describe("parseIcs", () => {
  it("reads UTC, zoned and all day times", () => {
    const { events } = parseIcs(
      wrap(
        event("UID:a\nSUMMARY:Utc\nDTSTART:20261030T103000Z\nDTEND:20261030T120000Z\n") +
          event("UID:b\nSUMMARY:Zoned\nDTSTART;TZID=Europe/Berlin:20261220T235900\n") +
          event("UID:c\nSUMMARY:Day\nDTSTART;VALUE=DATE:20261012\nDTEND;VALUE=DATE:20261013\n")
      )
    );

    expect(events[0].start).toEqual({ allDay: false, at: new Date("2026-10-30T10:30:00Z") });
    expect(events[1].start).toEqual({ allDay: false, at: new Date("2026-12-20T22:59:00Z") });
    expect(events[1].end).toBeNull();
    expect(events[2].start).toEqual({ allDay: true, day: "2026-10-12" });
    expect(events[2].end).toEqual({ allDay: true, day: "2026-10-13" });
  });

  it("applies summer time to a zoned time and falls back to the Berlin clock without TZID", () => {
    const { events } = parseIcs(
      wrap(event("UID:a\nSUMMARY:Summer\nDTSTART;TZID=Europe/Berlin:20261018T235900\n") + event("UID:b\nSUMMARY:Floating\nDTSTART:20261018T235900\n"))
    );

    expect(events[0].start).toEqual({ allDay: false, at: new Date("2026-10-18T21:59:00Z") });
    expect(events[1].start).toEqual(events[0].start);
  });

  it("unfolds lines and unescapes text, with CRLF or LF line ends", () => {
    const text = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nURL:https://example.org/x?pStp\r\n SpNr=459293\r\nSUMMARY:UNIX\\nLinux SE\\, Gruppe\\; A \\\\ B\r\nDTSTART:20261030T103000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
    const [parsed] = parseIcs(text).events;

    expect(parsed.url).toBe("https://example.org/x?pStpSpNr=459293");
    expect(parsed.summary).toBe("UNIX\nLinux SE, Gruppe; A \\ B");
  });

  it("keeps a colon in a value and a quoted TZID", () => {
    const { events } = parseIcs(wrap(event('UID:a\nSUMMARY:Raum: 0.363\nDTSTART;TZID="Europe/Berlin":20261030T103000\n')));

    expect(events[0].summary).toBe("Raum: 0.363");
    expect(events[0].start).toEqual({ allDay: false, at: new Date("2026-10-30T09:30:00Z") });
  });

  it("skips an event with RRULE and counts it, but not the RRULE of a time zone", () => {
    const zone =
      "BEGIN:VTIMEZONE\nTZID:Europe/Berlin\nBEGIN:STANDARD\nDTSTART:19961027T030000\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\nEND:STANDARD\nEND:VTIMEZONE\n";
    const result = parseIcs(wrap(zone + event("UID:a\nSUMMARY:Weekly\nDTSTART:20261030T103000Z\nRRULE:FREQ=WEEKLY\n") + event("UID:b\nSUMMARY:Once\nDTSTART:20261030T103000Z\n")));

    expect(result.events.map((item) => item.uid)).toEqual(["b"]);
    expect(result.skippedRecurring).toBe(1);
    expect(result.skippedInvalid).toBe(0);
  });

  it("ignores properties of an alarm inside an event", () => {
    const alarm = "BEGIN:VALARM\nSUMMARY:Alarm\nDTSTART:20000101T000000Z\nEND:VALARM\n";
    const { events } = parseIcs(wrap(event(`UID:a\nSUMMARY:Real\n${alarm}DTSTART:20261030T103000Z\n`)));

    expect(events).toHaveLength(1);
    expect(events[0].summary).toBe("Real");
  });

  it("counts broken events instead of dropping them silently", () => {
    const result = parseIcs(
      wrap(
        event("SUMMARY:No uid\nDTSTART:20261030T103000Z\n") +
          event("UID:b\nSUMMARY:Bad date\nDTSTART:20261330T103000Z\n") +
          event("UID:c\nSUMMARY:Bad zone\nDTSTART;TZID=Mars/Base:20261030T103000\n") +
          "BEGIN:VEVENT\nUID:d\nSUMMARY:Cut off\n"
      )
    );

    expect(result.events).toEqual([]);
    expect(result.skippedInvalid).toBe(4);
  });

  it("converts a whole day to local midnight and an instant to itself", () => {
    expect(icsTimeToDate({ allDay: true, day: "2026-10-12" })).toEqual(new Date("2026-10-11T22:00:00Z"));
    expect(icsTimeToDate({ allDay: false, at: new Date("2026-10-12T08:00:00Z") })).toEqual(new Date("2026-10-12T08:00:00Z"));
    expect(localInstant("2026-12-20", 23, 59)).toEqual(new Date("2026-12-20T22:59:00Z"));
  });

  it("reads both sample feeds without skipping anything", () => {
    const campus = parseIcs(readFixture("campus.sample.ics"));
    const ilias = parseIcs(readFixture("ilias.sample.ics"));

    expect(campus).toMatchObject({ skippedInvalid: 0, skippedRecurring: 0 });
    expect(campus.events).toHaveLength(14);
    expect(ilias).toMatchObject({ skippedInvalid: 0, skippedRecurring: 0 });
    expect(ilias.events).toHaveLength(27);
  });
});
