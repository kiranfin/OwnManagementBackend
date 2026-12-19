import { maskIban } from "./mask-iban";

describe("maskIban", () => {
  it("keeps the first four and the last four characters", () => {
    expect(maskIban("DE89 3704 0044 0532 0130 00")).toBe("DE89 •••• 3000");
  });

  it("answers null when there is no usable IBAN", () => {
    expect(maskIban(null)).toBeNull();
    expect(maskIban("")).toBeNull();
    expect(maskIban("DE12")).toBeNull();
  });
});
