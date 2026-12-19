import { Prisma } from "@prisma/client";
import { FintsBankingInformation } from "./fints/readonly-fints";

/** What `FinanceConnection.state` holds for a bank. The banking information is the answer of the last synchronisation. */
export type FintsState = {
  bankName: string | null;
  bankUrl: string;
  bankingInformation: FintsBankingInformation;
  blz: string;
  tanMethodId: number;
};

/** What `FinanceConnection.state` holds for Scalable. The session itself lives in the CLI folder of the connection. */
export type ScalableState = { loginAt: string | null; portfolioId: string | null };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function readFintsState(json: Prisma.JsonValue): FintsState {
  if (!isRecord(json) || typeof json.bankUrl !== "string" || typeof json.blz !== "string" || typeof json.tanMethodId !== "number" || !isRecord(json.bankingInformation)) {
    throw new Error("The stored bank state is incomplete");
  }

  return {
    bankName: typeof json.bankName === "string" ? json.bankName : null,
    bankUrl: json.bankUrl,
    bankingInformation: json.bankingInformation as unknown as FintsBankingInformation,
    blz: json.blz,
    tanMethodId: json.tanMethodId
  };
}

export function readScalableState(json: Prisma.JsonValue): ScalableState {
  const record = isRecord(json) ? json : {};

  return {
    loginAt: typeof record.loginAt === "string" ? record.loginAt : null,
    portfolioId: typeof record.portfolioId === "string" ? record.portfolioId : null
  };
}

/** Prisma's JSON input type does not take class instances, the state goes through JSON on purpose. */
export const toJson = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
