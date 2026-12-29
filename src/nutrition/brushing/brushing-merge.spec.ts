import { replacedManual, shouldExtend } from "./brushing-merge";

const at = (time: string) => ({ startedAt: new Date(`2026-12-28T${time}:00.000Z`) });

describe("shouldExtend", () => {
  it("takes over only a longer duration of a session that is not deleted", () => {
    expect(shouldExtend({ deletedAt: null, durationSec: 90 }, { durationSec: 120 })).toBe(true);
    expect(shouldExtend({ deletedAt: null, durationSec: 120 }, { durationSec: 120 })).toBe(false);
    expect(shouldExtend({ deletedAt: null, durationSec: 120 }, { durationSec: 90 })).toBe(false);
    expect(shouldExtend({ deletedAt: new Date(), durationSec: 90 }, { durationSec: 120 })).toBe(false);
  });
});

describe("replacedManual", () => {
  it("picks the closest typed entry within 15 minutes", () => {
    const manuals = [at("07:00"), at("07:20"), at("07:14")];

    expect(replacedManual(manuals, at("07:15").startedAt)).toBe(manuals[2]);
  });

  it("keeps entries that are further away", () => {
    expect(replacedManual([at("06:59"), at("07:31")], at("07:15").startedAt)).toBeNull();
    expect(replacedManual([], at("07:15").startedAt)).toBeNull();
  });
});
