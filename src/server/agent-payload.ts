import { CheckOptions } from "./check-options";
import { CheckKind, ServiceExpect } from "./server.types";

/** What an agent needs to run one check. `healthUrl` is a copy of `target`, so agents before 1.4.0 keep working for web addresses. */
export type CheckPayload = {
  kind: CheckKind;
  target: string;
  options: CheckOptions | null;
  healthUrl: string;
  expect: ServiceExpect;
  timeoutMs: number;
};

type CheckInput = { kind: CheckKind; target: string; options: CheckOptions | null; expect: ServiceExpect; timeoutMs: number };

/** Only the settings the agent reads go to it (the warning settings stay with the backend). */
export function checkPayload(input: CheckInput): CheckPayload {
  const followRedirects = input.kind === "http" ? input.options?.followRedirects : undefined;

  return {
    expect: input.expect,
    healthUrl: input.target,
    kind: input.kind,
    options: followRedirects === undefined ? null : { followRedirects },
    target: input.target,
    timeoutMs: input.timeoutMs
  };
}
