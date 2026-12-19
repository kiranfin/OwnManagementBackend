import { depotDayChange, depotGain, holdingGain } from "./finance-depot-math";

describe("depotDayChange", () => {
  it("works out the change since yesterday from the day change of each holding", () => {
    // 10060 now after +0.6 % is 10000 before, 5000 now after -1 % is about 5050.5 before
    const result = depotDayChange([
      { costCents: null, dayChangeBp: 60, valueCents: 10060 },
      { costCents: null, dayChangeBp: -100, valueCents: 5000 }
    ]);

    expect(result?.cents).toBe(9);
    expect(result?.bp).toBe(6);
  });

  it("leaves out holdings with unknown values and answers null when nothing is known", () => {
    expect(depotDayChange([{ costCents: null, dayChangeBp: null, valueCents: 1000 }, { costCents: null, dayChangeBp: 10, valueCents: null }])).toBeNull();
    expect(depotDayChange([])).toBeNull();
    expect(depotDayChange([{ costCents: null, dayChangeBp: 100, valueCents: 10100 }, { costCents: null, dayChangeBp: null, valueCents: 500 }])?.cents).toBe(100);
  });
});

describe("holdingGain", () => {
  it("is value minus cost", () => {
    expect(holdingGain({ costCents: 780000, dayChangeBp: null, valueCents: 912075 })).toEqual({ bp: 1693, cents: 132075 });
  });

  it("is null without a cost", () => {
    expect(holdingGain({ costCents: null, dayChangeBp: null, valueCents: 100 })).toBeNull();
    expect(holdingGain({ costCents: 0, dayChangeBp: null, valueCents: 100 })).toBeNull();
  });
});

describe("depotGain", () => {
  it("sums value and cost of the positions with a known cost", () => {
    expect(
      depotGain([
        { costCents: 100000, dayChangeBp: null, valueCents: 120000 },
        { costCents: 50000, dayChangeBp: null, valueCents: 45000 },
        { costCents: null, dayChangeBp: null, valueCents: 99999 }
      ])
    ).toEqual({ bp: 1000, cents: 15000 });
  });

  it("is null when no cost is known", () => {
    expect(depotGain([{ costCents: null, dayChangeBp: null, valueCents: 100 }])).toBeNull();
    expect(depotGain([])).toBeNull();
  });
});
