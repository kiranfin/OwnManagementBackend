import { ConfigService } from "@nestjs/config";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AppEnv } from "../config/env.validation";
import { DesktopReleaseStore, installerName } from "./desktop-release.store";

describe("DesktopReleaseStore", () => {
  let folder: string;
  let store: DesktopReleaseStore;
  const save = (version: string) => store.save({ notes: "", signature: "sig", version }, Buffer.from(`installer ${version}`));

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "om-releases-"));
    const config = { get: () => join(folder, "releases") } as unknown as ConfigService<AppEnv, true>;
    store = new DesktopReleaseStore(config);
  });

  afterEach(() => rm(folder, { force: true, recursive: true }));

  it("has no release before the first upload", async () => {
    await expect(store.latest()).resolves.toBeNull();
    await expect(store.installer(installerName("0.31.7"))).resolves.toBeNull();
  });

  it("keeps only the newest three", async () => {
    for (const version of ["0.31.9", "0.31.10", "0.31.7", "0.32.0", "0.31.8"]) await save(version);

    await expect(store.latest()).resolves.toMatchObject({ version: "0.32.0" });
    expect((await readdir(join(folder, "releases"))).filter((name) => name.endsWith(".exe")).sort()).toEqual(
      ["0.31.10", "0.31.9", "0.32.0"].map(installerName)
    );
  });

  it("only hands out installers of a release", async () => {
    await save("0.31.7");

    await expect(store.installer(installerName("0.31.7"))).resolves.toMatchObject({ size: 16 });
    await expect(store.installer("0.31.7.json")).resolves.toBeNull();
    await expect(store.installer("../0.31.7.json")).resolves.toBeNull();
  });
});
