-- CreateEnum
CREATE TYPE "FinanceConnectionKind" AS ENUM ('FINTS', 'SCALABLE');

-- CreateEnum
CREATE TYPE "FinanceConnectionStatus" AS ENUM ('OK', 'NEEDS_APPROVAL', 'EXPIRED', 'ERROR');

-- CreateEnum
CREATE TYPE "FinanceAccountKind" AS ENUM ('GIRO', 'SAVINGS', 'CARD', 'DEPOT', 'CASH');

-- CreateTable
CREATE TABLE "FinanceConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "FinanceConnectionKind" NOT NULL,
    "status" "FinanceConnectionStatus" NOT NULL DEFAULT 'OK',
    "lastAttemptAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastError" TEXT,
    "failingSince" TIMESTAMP(3),
    "failurePushedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "reminderSentAt" TIMESTAMP(3),
    "secretCipher" TEXT,
    "state" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceAccount" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "FinanceAccountKind" NOT NULL,
    "name" TEXT NOT NULL,
    "ibanMasked" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "balanceCents" BIGINT,
    "balanceAt" TIMESTAMP(3),
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "externalId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceTransaction" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "bookingDate" TIMESTAMP(3) NOT NULL,
    "valueDate" TIMESTAMP(3),
    "amountCents" BIGINT NOT NULL,
    "counterparty" TEXT,
    "purpose" TEXT,
    "kind" TEXT,
    "pending" BOOLEAN NOT NULL DEFAULT false,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceHolding" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "isin" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" DECIMAL(24,8) NOT NULL,
    "valueCents" BIGINT,
    "costCents" BIGINT,
    "dayChangeBp" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceHolding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceSavingsPlan" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "isin" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amountCents" BIGINT NOT NULL,
    "interval" TEXT NOT NULL,
    "nextDate" TIMESTAMP(3),

    CONSTRAINT "FinanceSavingsPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceSnapshot" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "totalCents" BIGINT NOT NULL,
    "giroCents" BIGINT NOT NULL,
    "depotCents" BIGINT NOT NULL,
    "cashCents" BIGINT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinanceConnection_userId_idx" ON "FinanceConnection"("userId");

-- CreateIndex
CREATE INDEX "FinanceAccount_userId_idx" ON "FinanceAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceAccount_connectionId_externalId_key" ON "FinanceAccount"("connectionId", "externalId");

-- CreateIndex
CREATE INDEX "FinanceTransaction_accountId_bookingDate_idx" ON "FinanceTransaction"("accountId", "bookingDate" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "FinanceTransaction_accountId_hash_key" ON "FinanceTransaction"("accountId", "hash");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceHolding_accountId_isin_key" ON "FinanceHolding"("accountId", "isin");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceSavingsPlan_accountId_isin_key" ON "FinanceSavingsPlan"("accountId", "isin");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceSnapshot_userId_day_key" ON "FinanceSnapshot"("userId", "day");

-- AddForeignKey
ALTER TABLE "FinanceConnection" ADD CONSTRAINT "FinanceConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceAccount" ADD CONSTRAINT "FinanceAccount_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "FinanceConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinanceAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceHolding" ADD CONSTRAINT "FinanceHolding_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinanceAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceSavingsPlan" ADD CONSTRAINT "FinanceSavingsPlan_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinanceAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceSnapshot" ADD CONSTRAINT "FinanceSnapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

