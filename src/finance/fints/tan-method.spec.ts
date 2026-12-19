import { pickTanMethod } from "./tan-method";

describe("pickTanMethod", () => {
  it("prefers the decoupled push method", () => {
    expect(
      pickTanMethod([
        { decoupled: false, id: 910, name: "chipTAN optisch" },
        { decoupled: true, id: 921, name: "Sparkasse pushTAN" },
        { decoupled: true, id: 922, name: "Freigabe per Banking App" }
      ])?.id
    ).toBe(921);
  });

  it("falls back to any decoupled method", () => {
    expect(pickTanMethod([{ decoupled: true, id: 5, name: "App Freigabe" }])?.id).toBe(5);
  });

  it("answers null when nothing can be approved on the phone", () => {
    expect(pickTanMethod([{ decoupled: false, id: 910, name: "chipTAN optisch" }])).toBeNull();
    expect(pickTanMethod([])).toBeNull();
  });
});
