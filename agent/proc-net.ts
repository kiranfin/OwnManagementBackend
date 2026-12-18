import { readdir, readFile, readlink } from "node:fs/promises";
import { basename, join } from "node:path";
import { platform } from "node:os";
import { nameFromPath, parseEnvironName, parseSystemdUnit, scriptPathFromCommand } from "./service-name";

// Linux only helpers that read /proc. Everything returns empty results instead of throwing, so the server
// module keeps working on Windows (local development) and when permissions are missing.

export type ListeningSocket = {
  port: number;
  /** Bind address, for example 0.0.0.0, 127.0.0.1 or ::. */
  address: string;
  inode: string;
};

export type ProcessInfo = {
  pid: number;
  name: string;
  command: string;
  /** Working directory, null when the process belongs to another user. */
  directory: string | null;
  /** "name" from package.json in the working directory, if there is one. */
  packageName: string | null;
  /** `npm_package_name` or pm2's `name` from the environment of the process. */
  environName: string | null;
  /** The systemd service this process runs in, without `.service`. */
  unitName: string | null;
  /** The last meaningful folder of the script path or the working directory. */
  pathName: string | null;
};

const LISTEN_STATE = "0A";

export function procAvailable() {
  return platform() === "linux";
}

/** All TCP sockets in state LISTEN, from /proc/net/tcp and /proc/net/tcp6, one entry per port. */
export async function listListeningSockets(): Promise<ListeningSocket[]> {
  if (!procAvailable()) return [];

  const byPort = new Map<number, ListeningSocket>();

  for (const file of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let text: string;

    try {
      text = await readFile(file, "utf8");
    } catch {
      continue;
    }

    for (const line of text.split("\n").slice(1)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 10 || parts[3] !== LISTEN_STATE) continue;

      const [addressHex, portHex] = parts[1].split(":");
      const port = parseInt(portHex, 16);

      if (!byPort.has(port)) {
        byPort.set(port, { address: decodeAddress(addressHex), inode: parts[9], port });
      }
    }
  }

  return [...byPort.values()].sort((a, b) => a.port - b.port);
}

export async function listeningPorts(): Promise<Set<number> | null> {
  if (!procAvailable()) return null;
  return new Set((await listListeningSockets()).map((socket) => socket.port));
}

/**
 * Maps socket inodes to the process that holds them by reading /proc/<pid>/fd.
 * Processes of other users are skipped (EACCES) unless the backend runs as root.
 */
export async function findProcessesForInodes(inodes: string[]): Promise<Map<string, ProcessInfo>> {
  const result = new Map<string, ProcessInfo>();
  if (!procAvailable() || !inodes.length) return result;

  const wanted = new Set(inodes.map((inode) => `socket:[${inode}]`));
  let pids: string[];

  try {
    pids = (await readdir("/proc")).filter((entry) => /^\d+$/.test(entry));
  } catch {
    return result;
  }

  for (const pid of pids) {
    let fds: string[];

    try {
      fds = await readdir(`/proc/${pid}/fd`);
    } catch {
      continue;
    }

    for (const fd of fds) {
      let target: string;

      try {
        target = await readlink(`/proc/${pid}/fd/${fd}`);
      } catch {
        continue;
      }

      if (!wanted.has(target)) continue;

      const inode = target.slice(8, -1);
      if (!result.has(inode)) {
        result.set(inode, await readProcess(Number(pid)));
      }
      if (result.size === wanted.size) return result;
    }
  }

  return result;
}

async function readProcess(pid: number): Promise<ProcessInfo> {
  const name = (await readText(`/proc/${pid}/comm`))?.trim() ?? "unbekannt";
  const fullCommand = ((await readText(`/proc/${pid}/cmdline`)) ?? "").split("\0").filter(Boolean).join(" ") || name;
  let directory: string | null = null;

  try {
    directory = await readlink(`/proc/${pid}/cwd`);
  } catch {
    directory = null;
  }

  const environ = await readText(`/proc/${pid}/environ`);
  const cgroup = await readText(`/proc/${pid}/cgroup`);

  return {
    command: shortenCommand(fullCommand),
    directory,
    environName: environ ? parseEnvironName(environ) : null,
    name,
    packageName: directory ? await readPackageName(pid, directory) : null,
    pathName: nameFromPath(scriptPathFromCommand(fullCommand)) ?? nameFromPath(directory),
    pid,
    unitName: cgroup ? parseSystemdUnit(cgroup) : null
  };
}

async function readText(path: string) {
  try {
    return await readFile(path, "utf8");
  } catch {
    return null;
  }
}

/**
 * `/proc/<pid>/root` is the process's own view of the file system, so the file is found even when the agent itself
 * can not see `/home` (ProtectHome). The direct path stays as a fallback for kernels that deny the proc path.
 */
async function readPackageName(pid: number, directory: string) {
  for (const path of [`/proc/${pid}/root${directory}/package.json`, join(directory, "package.json")]) {
    const text = await readText(path);
    if (!text) continue;

    try {
      const pkg = JSON.parse(text) as { name?: unknown };
      if (typeof pkg.name === "string") return pkg.name;
    } catch {
      continue;
    }
  }

  return null;
}

/** "/usr/bin/node /home/x/app/dist/main.js" becomes "node dist/main.js" when it runs inside that folder. */
function shortenCommand(command: string) {
  return command
    .split(" ")
    .map((part, index) => (index === 0 ? basename(part) : part.replace(/^.*\/(dist|build|src)\//, "$1/")))
    .join(" ")
    .slice(0, 160);
}

function decodeAddress(hex: string) {
  if (hex.length === 8) {
    // IPv4, little endian.
    return [6, 4, 2, 0].map((index) => parseInt(hex.slice(index, index + 2), 16)).join(".");
  }

  if (/^0+$/.test(hex)) return "::";
  if (hex === "00000000000000000000000001000000") return "::1";
  return "ipv6";
}

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "0.0.0.0"];

/** Does this host name or address mean the machine the agent runs on. */
export function isLocalHost(host: string) {
  return LOCAL_HOSTS.includes(host.replace(/^\[|\]$/g, ""));
}

/** Port of a URL that points to this machine, null for remote hosts. */
export function localPort(url: string): number | null {
  try {
    const parsed = new URL(url);

    if (!isLocalHost(parsed.hostname)) return null;
    if (parsed.port) return Number(parsed.port);
    return parsed.protocol === "https:" ? 443 : 80;
  } catch {
    return null;
  }
}
