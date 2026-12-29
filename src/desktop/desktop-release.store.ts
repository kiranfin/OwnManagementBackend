import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { AppEnv } from "../config/env.validation";
import { compareVersions, RELEASE_VERSION_PATTERN } from "./release-version";

/** How many installers stay on the disk. */
const KEPT_RELEASES = 3;
const METADATA_SUFFIX = ".json";

export type DesktopRelease = {
  version: string;
  notes: string;
  /** Signature of the installer in the format of the Tauri updater. The app verifies it, the backend only hands it on. */
  signature: string;
  publishedAt: string;
};

export type NewRelease = Omit<DesktopRelease, "publishedAt">;

/** The file name of the installer of a version. */
export function installerName(version: string) {
  return `OwnManagement_${version}_x64-setup.exe`;
}

/**
 * The installers of the Windows app on the disk (`DESKTOP_RELEASE_DIR`): per version the installer and a small JSON file.
 * The JSON file is written last, so a release only exists once its installer is complete.
 */
@Injectable()
export class DesktopReleaseStore {
  private readonly logger = new Logger(DesktopReleaseStore.name);
  private readonly folder: string;

  constructor(config: ConfigService<AppEnv, true>) {
    this.folder = resolve(config.get("DESKTOP_RELEASE_DIR", { infer: true }));
  }

  /** The newest release, or null before the first upload. */
  async latest(): Promise<DesktopRelease | null> {
    const [newest] = await this.versions();
    if (!newest) return null;
    return JSON.parse(await readFile(this.metadataPath(newest), "utf8")) as DesktopRelease;
  }

  /** Where the installer with this file name lies, or null when it belongs to no release. */
  async installer(fileName: string) {
    const version = (await this.versions()).find((candidate) => installerName(candidate) === fileName);
    if (!version) return null;

    const path = join(this.folder, fileName);
    return { path, size: (await stat(path)).size };
  }

  /** Stores a release, replacing one of the same version, and removes all but the newest ones. */
  async save(release: NewRelease, installer: Buffer) {
    await mkdir(this.folder, { recursive: true });
    await this.writeAtomically(join(this.folder, installerName(release.version)), installer);

    const metadata: DesktopRelease = { ...release, publishedAt: new Date().toISOString() };
    await this.writeAtomically(this.metadataPath(release.version), JSON.stringify(metadata));
    await this.removeOld();
  }

  /** The stored versions, newest first. */
  private async versions() {
    let names: string[];
    try {
      names = await readdir(this.folder);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }

    return names
      .filter((name) => name.endsWith(METADATA_SUFFIX))
      .map((name) => name.slice(0, -METADATA_SUFFIX.length))
      .filter((version) => RELEASE_VERSION_PATTERN.test(version))
      .sort((left, right) => compareVersions(right, left));
  }

  private metadataPath(version: string) {
    return join(this.folder, `${version}${METADATA_SUFFIX}`);
  }

  private async writeAtomically(path: string, content: Buffer | string) {
    const draft = `${path}.new`;
    await writeFile(draft, content);
    await rename(draft, path);
  }

  private async removeOld() {
    for (const version of (await this.versions()).slice(KEPT_RELEASES)) {
      await rm(this.metadataPath(version), { force: true });
      await rm(join(this.folder, installerName(version)), { force: true });
      this.logger.log(`Removed the Windows release ${version}`);
    }
  }
}
