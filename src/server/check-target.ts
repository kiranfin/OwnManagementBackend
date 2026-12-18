import { BadRequestException } from "@nestjs/common";
import { CheckKind } from "./server.types";

const MAX_PORT = 65535;
const HOST_PORT = /^(?:\[([0-9A-Fa-f:.]+)\]|([A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?)):(\d{1,5})$/;
/** No leading dash, so a unit or container name can never be read as an option by the tool that gets it. */
const UNIT_NAME = /^[A-Za-z0-9@._:][A-Za-z0-9@._:-]{0,99}$/;
const CONTAINER_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

/** A `host:port` target split up. Null when the text is not one. */
export function parseHostPort(target: string): { host: string; port: number } | null {
  const match = HOST_PORT.exec(target.trim());
  if (!match) return null;

  const port = Number(match[3]);
  return port >= 1 && port <= MAX_PORT ? { host: match[1] ?? match[2], port } : null;
}

/** Why a target is wrong for its kind (German, shown in the app), null when it is fine. */
export function targetProblem(kind: CheckKind, target: string): string | null {
  const text = target.trim();

  switch (kind) {
    case "http":
      return isWebAddress(text) ? null : "Die Adresse muss mit http:// oder https:// beginnen";
    case "minecraft":
    case "tcp":
      return parseHostPort(text) ? null : "Host und Port fehlen, zum Beispiel mc.example.com:25565";
    case "systemd":
      return UNIT_NAME.test(text) ? null : "Der Name der Unit enthält ungültige Zeichen";
    case "docker":
      return CONTAINER_NAME.test(text) ? null : "Der Name des Containers enthält ungültige Zeichen";
  }
}

/** The target as it is stored, trimmed. Throws 400 when it does not fit the kind. */
export function validateTarget(kind: CheckKind, target: string): string {
  const problem = targetProblem(kind, target);
  if (problem) throw new BadRequestException(problem);
  return target.trim();
}

function isWebAddress(text: string) {
  try {
    const url = new URL(text);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}
