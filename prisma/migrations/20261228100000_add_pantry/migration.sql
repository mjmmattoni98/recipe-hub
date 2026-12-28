-- CreateEnum
CREATE TYPE "PantryLocation" AS ENUM ('PANTRY', 'FRIDGE', 'FREEZER');

-- CreateEnum
CREATE TYPE "PantryUnit" AS ENUM ('UNIT', 'PACKAGE', 'G', 'KG', 'ML', 'L');

-- CreateTable
CREATE TABLE "PantryItem" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" DECIMAL(8,2) NOT NULL,
    "unit" "PantryUnit" NOT NULL,
    "location" "PantryLocation" NOT NULL,
    "expiresAt" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PantryItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PantryItem_familyId_idx" ON "PantryItem"("familyId");

-- AddForeignKey
ALTER TABLE "PantryItem" ADD CONSTRAINT "PantryItem_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

