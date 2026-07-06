-- CreateTable
CREATE TABLE "TransitPlace" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "radiusKm" DOUBLE PRECISION NOT NULL DEFAULT 1.5,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransitPlace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransitConnection" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT,
    "originId" TEXT NOT NULL,
    "originName" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "destinationName" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "transitPlaceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransitConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TransitPlace_userId_idx" ON "TransitPlace"("userId");

-- CreateIndex
CREATE INDEX "TransitConnection_transitPlaceId_sortOrder_idx" ON "TransitConnection"("transitPlaceId", "sortOrder");

-- AddForeignKey
ALTER TABLE "TransitPlace" ADD CONSTRAINT "TransitPlace_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransitConnection" ADD CONSTRAINT "TransitConnection_transitPlaceId_fkey" FOREIGN KEY ("transitPlaceId") REFERENCES "TransitPlace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
