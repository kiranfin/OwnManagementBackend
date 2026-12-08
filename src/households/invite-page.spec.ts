import { InvitePageController } from "./invite-page.controller";

describe("invite page", () => {
  const controller = new InvitePageController();

  it("shows the code and the app link for a valid code", () => {
    const page = controller.show("abc234");

    expect(page).toContain("ownmanagement://join/ABC234");
    expect(page).toContain(">ABC234<");
  });

  it("does not put an invalid code into the page", () => {
    const page = controller.show("<script>alert(1)</script>");

    expect(page).not.toContain("<script>alert");
    expect(page).toContain("Einladung ungültig");
  });
});
