import { publicBaseUrl } from "./public-base-url";

const request = { get: (name: string) => (name === "host" ? "om.example.com" : undefined), protocol: "https" };

describe("publicBaseUrl", () => {
  it("prefers the configured address", () => {
    expect(publicBaseUrl("https://api.example.com", request)).toBe("https://api.example.com");
  });

  it("falls back to the address of the request", () => {
    expect(publicBaseUrl(undefined, request)).toBe("https://om.example.com");
  });
});
