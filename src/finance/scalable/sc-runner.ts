import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ChildProcess, execFile, spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AppEnv } from "../../config/env.validation";
import { SC_TIMEOUT_MS } from "../finance.constants";
import { ReadCommandName, ReadParams, assertReadOnlyArgs, buildReadArgs } from "./read-commands";

const FOLDER_MODE = 0o700;
const CONFIG_TOML = '[auth]\nsession_backend = "file"\n';
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
const ID_PATTERN = /^[A-Za-z0-9]{8,64}$/;

/** A CLI call that did not succeed. `code` is the machine readable error of `--json` output when there was one. */
export class ScError extends Error {
  constructor(
    message: string,
    readonly exitCode: number | null,
    readonly code: string | null
  ) {
    super(message);
  }
}

/** A running `sc login`: what it printed so far and how it ended. */
export type LoginProcess = { child: ChildProcess; exitCode: number | null; output: string };

function errorCodeOf(text: string): string | null {
  return /"code"\s*:\s*"([a-z_]+)"/.exec(text)?.[1] ?? null;
}

/**
 * Runs the Scalable CLI. Every connection gets its own folder (`SC_DATA_DIR/<connectionId>`, mode 0700) as home and
 * config directory, so sessions never mix. No shell is involved, and only argument lists from `read-commands.ts` run.
 */
@Injectable()
export class ScRunner {
  private readonly logger = new Logger(ScRunner.name);

  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  /** Runs one read command and returns its parsed JSON. Throws `ScError` when the CLI fails. */
  async runJson(connectionId: string, name: ReadCommandName, params: ReadParams = {}): Promise<unknown> {
    const { stdout } = await this.exec(connectionId, buildReadArgs(name, params));

    try {
      return JSON.parse(stdout) as unknown;
    } catch {
      throw new ScError("The Scalable CLI did not answer with JSON", 0, null);
    }
  }

  /** Starts `sc login --local-read-only`. The person finishes the login in a browser, nothing is typed here. */
  async startLogin(connectionId: string): Promise<LoginProcess> {
    const args = buildReadArgs("login");
    const dir = await this.prepareFolder(connectionId);
    const child = spawn(this.binary(), args, { env: this.envFor(dir), stdio: ["ignore", "pipe", "pipe"] });
    const login: LoginProcess = { child, exitCode: null, output: "" };
    const collect = (chunk: Buffer) => {
      login.output = (login.output + chunk.toString("utf8")).slice(-MAX_OUTPUT_BYTES);
    };

    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
    child.on("error", (error) => {
      this.logger.warn(`sc login could not start: ${error.message}`);
      login.exitCode = login.exitCode ?? 1;
    });
    child.on("close", (code) => {
      login.exitCode = code ?? 1;
    });

    return login;
  }

  /** Deletes the session folder of a connection. The CLI has nothing to log out of: the session ends with the files. */
  async removeFolder(connectionId: string): Promise<void> {
    await rm(this.folderOf(connectionId), { force: true, recursive: true });
  }

  private async exec(connectionId: string, args: string[]): Promise<{ stdout: string }> {
    assertReadOnlyArgs(args);

    const dir = await this.prepareFolder(connectionId);

    return new Promise((resolve, reject) => {
      execFile(this.binary(), args, { env: this.envFor(dir), maxBuffer: MAX_OUTPUT_BYTES, timeout: SC_TIMEOUT_MS }, (error, stdout, stderr) => {
        if (!error) {
          resolve({ stdout });
          return;
        }

        const exitCode = typeof error.code === "number" ? error.code : null;
        // The CLI reports its errors as JSON on stdout or text on stderr. The text may name the person, so it is not logged.
        reject(new ScError(error.killed ? "The Scalable CLI took too long" : "The Scalable CLI failed", exitCode, errorCodeOf(stdout) ?? errorCodeOf(stderr)));
      });
    });
  }

  private binary(): string {
    return this.config.get("SC_BINARY", { infer: true });
  }

  private folderOf(connectionId: string): string {
    // The id ends up in a path, so it must be a plain id and never contain a separator or "..".
    if (!ID_PATTERN.test(connectionId)) throw new Error("Invalid connection id");

    return join(this.config.get("SC_DATA_DIR", { infer: true }), connectionId);
  }

  private async prepareFolder(connectionId: string): Promise<string> {
    const dir = this.folderOf(connectionId);
    const configDir = join(dir, "scalable-cli");

    await mkdir(configDir, { mode: FOLDER_MODE, recursive: true });
    await writeFile(join(configDir, "config.toml"), CONFIG_TOML, { mode: 0o600 });

    return dir;
  }

  private envFor(dir: string): NodeJS.ProcessEnv {
    return { HOME: dir, LANG: "C.UTF-8", NO_COLOR: "1", PATH: process.env.PATH, XDG_CONFIG_HOME: dir };
  }
}
