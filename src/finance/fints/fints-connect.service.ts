import { Injectable, ServiceUnavailableException, UnprocessableEntityException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FinanceConnectionKind, FinanceConnectionStatus } from "@prisma/client";
import { AppEnv } from "../../config/env.validation";
import { PrismaService } from "../../prisma/prisma.service";
import { ConnectFintsDto } from "../dto/connect-fints.dto";
import { FinanceCrypto } from "../finance-crypto";
import { AccountView, toAccountView } from "../finance-views";
import { toJson } from "../finance-state";
import { assertPublicBankUrl } from "./bank-url";
import { FintsDialogStore } from "./fints-dialog.store";
import { Flow, chain, guard, toFlow } from "./fints-flow";
import { maskIban } from "../mask-iban";
import { accountKindOf } from "./fints-mapper";
import { FlowAnswer, present } from "./flow-answer";
import { FintsAccount, ReadonlyFints } from "./readonly-fints";
import { pickTanMethod } from "./tan-method";

export type FintsConnected = { accounts: AccountView[]; connectionId: string };

const NO_PUSH_METHOD = "Die Bank bietet kein Verfahren mit Freigabe in der App an. Mehr geht hier nicht.";
const BAD_URL = "Die FinTS Adresse ist nicht erlaubt. Sie muss eine öffentliche https Adresse der Bank sein.";

/** Connects a bank: login, the push approval on the phone, then the accounts the person wants to see. */
@Injectable()
export class FintsConnectService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FinanceCrypto,
    private readonly store: FintsDialogStore,
    private readonly config: ConfigService<AppEnv, true>
  ) {}

  async connect(userId: string, dto: ConnectFintsDto): Promise<FlowAnswer<FintsConnected>> {
    const productId = this.config.get("FINTS_PRODUCT_ID", { infer: true });
    const productVersion = this.config.get("FINTS_PRODUCT_VERSION", { infer: true });

    if (!productId || !productVersion) throw new ServiceUnavailableException("Die Bank Anbindung ist auf dem Server noch nicht eingerichtet (FINTS_PRODUCT_ID fehlt)");

    // Checks the key before the PIN travels anywhere: a missing key must fail here, not after the approval.
    const secret = this.crypto.encryptSecret({ loginName: dto.loginName, pin: dto.pin });
    const bankUrl = await assertPublicBankUrl(dto.bankUrl);

    if (!bankUrl) throw new UnprocessableEntityException(BAD_URL);

    const fints = await ReadonlyFints.open({ bankUrl, blz: dto.blz, loginName: dto.loginName, pin: dto.pin, productId, productVersion });
    const flow = await guard(
      () => this.login(userId, fints, { bankUrl, blz: dto.blz, secret }),
      () => Promise.resolve()
    );

    return present(this.store, userId, flow);
  }

  /** First synchronisation gives the bank's parameters, the second one (with the approval) gives the accounts. */
  private async login(userId: string, fints: ReadonlyFints, form: { bankUrl: string; blz: string; secret: string }): Promise<Flow<FintsConnected>> {
    const first = toFlow(await fints.synchronize(), (reference) => fints.synchronizeWithTan(reference));

    return chain(first, async () => {
      const method = pickTanMethod(fints.tanMethods());

      if (!method) return { message: NO_PUSH_METHOD, status: "failed" as const };

      fints.selectTanMethod(method.id);

      const second = toFlow(await fints.synchronize(), (reference) => fints.synchronizeWithTan(reference));

      return chain(second, async (accounts) => this.save(userId, fints, form, accounts));
    });
  }

  private async save(userId: string, fints: ReadonlyFints, form: { bankUrl: string; blz: string; secret: string }, found: FintsAccount[]): Promise<Flow<FintsConnected>> {
    const shown = found.flatMap((account) => {
      const kind = accountKindOf(account.type);

      return kind ? [{ account, kind }] : [];
    });

    if (shown.length === 0) return { message: "Die Bank hat kein Konto geliefert, das hier angezeigt werden kann.", status: "failed" };

    const connection = await this.prisma.financeConnection.create({
      data: {
        accounts: {
          create: shown.map(({ account, kind }) => ({
            currency: account.currency,
            externalId: account.externalId,
            ibanMasked: maskIban(account.iban),
            kind,
            name: account.name,
            userId,
            // The current account is the one everybody wants, the rest is switched on in the next step.
            visible: kind === "GIRO"
          }))
        },
        kind: FinanceConnectionKind.FINTS,
        secretCipher: form.secret,
        state: toJson({ bankName: fints.bankingInformation.bpd?.bankName ?? null, bankUrl: form.bankUrl, bankingInformation: fints.bankingInformation, blz: form.blz, tanMethodId: fints.tanMethodId }),
        status: FinanceConnectionStatus.OK,
        userId
      },
      include: { accounts: { orderBy: { createdAt: "asc" } } }
    });

    return { data: { accounts: connection.accounts.map((account) => toAccountView(account, connection)), connectionId: connection.id }, status: "done" };
  }
}
