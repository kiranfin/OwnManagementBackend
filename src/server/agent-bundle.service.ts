import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** `agent/` sits next to `src/` (and next to `dist/` in the Docker image). */
const AGENT_DIR = join(__dirname, "..", "..", "agent");
const BUNDLE_DIR = join(AGENT_DIR, "dist");
const URL_PLACEHOLDER = "__OM_URL__";
const CODE_PLACEHOLDER = "__OM_CODE__";
const INVALID_CODE_SCRIPT = `#!/usr/bin/env bash
echo "om-agent: Der Befehl ist ungültig oder abgelaufen. Hol dir in der App einen neuen (Server > Server verbinden)." >&2
exit 1
`;

export type AgentBundle = { version: string; files: Record<string, string> };

/**
 * Serves the built agent to the install script. The backend image contains the agent it was built with, so
 * updating the backend and running the install command again is how an agent gets updated.
 */
@Injectable()
export class AgentBundleService {
  private cached: AgentBundle | null = null;

  /** Version of the bundled agent, null when this backend was started without a built agent (local development). */
  latestVersion(): string | null {
    try {
      return this.bundle().version;
    } catch {
      return null;
    }
  }

  bundle(): AgentBundle {
    if (this.cached) return this.cached;

    if (!existsSync(BUNDLE_DIR)) {
      throw new ServiceUnavailableException("Der Agent ist auf diesem Backend nicht gebaut (npm run agent:build)");
    }

    const files: Record<string, string> = {};
    for (const name of readdirSync(BUNDLE_DIR).filter((file) => file.endsWith(".js"))) {
      files[name] = readFileSync(join(BUNDLE_DIR, name), "utf8");
    }

    const version = /AGENT_VERSION\s*=\s*"([^"]+)"/.exec(files["version.js"] ?? "")?.[1];
    if (!version) throw new ServiceUnavailableException("Der gebaute Agent hat keine Version");

    this.cached = { files, version };
    return this.cached;
  }

  /** The install script with this backend's address filled in, and the connect code when a server is being connected. */
  installScript(baseUrl: string, code = ""): string {
    return readFileSync(join(AGENT_DIR, "install.sh"), "utf8").replaceAll(URL_PLACEHOLDER, baseUrl).replaceAll(CODE_PLACEHOLDER, code);
  }

  /** What `curl .../agent/i/<code> | sudo bash` runs for a code that is unknown, expired or used up. */
  invalidCodeScript(): string {
    return INVALID_CODE_SCRIPT;
  }
}
