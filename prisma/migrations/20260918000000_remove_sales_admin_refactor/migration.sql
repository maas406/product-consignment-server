-- Remove admin/customer-sales functionality and align schema with the
-- consignor <-> consignee <-> consignment <-> payment business model.

-- 1) Drop commission + sale tables (dependent order first)
DROP TABLE IF EXISTS "Commission";
DROP TABLE IF EXISTS "SaleItem";
DROP TABLE IF EXISTS "Sale";

-- 2) StockMovementType: remove 'SALE'
CREATE TYPE "StockMovementType_new" AS ENUM ('CONSIGNMENT_OUT', 'RETURN', 'RESTOCK', 'ADJUSTMENT');
ALTER TABLE "StockMovement" ALTER COLUMN "type" TYPE "StockMovementType_new" USING ("type"::text::"StockMovementType_new");
DROP TYPE "StockMovementType";
ALTER TYPE "StockMovementType_new" RENAME TO "StockMovementType";

-- 3) ConsignmentStatus: remove 'DISPATCHED' and 'CANCELLED'
ALTER TABLE "Consignment" ALTER COLUMN "status" DROP DEFAULT;
CREATE TYPE "ConsignmentStatus_new" AS ENUM ('REQUESTED', 'ACCEPTED', 'REJECTED', 'COMPLETED');
ALTER TABLE "Consignment" ALTER COLUMN "status" TYPE "ConsignmentStatus_new" USING ("status"::text::"ConsignmentStatus_new");
DROP TYPE "ConsignmentStatus";
ALTER TYPE "ConsignmentStatus_new" RENAME TO "ConsignmentStatus";
ALTER TABLE "Consignment" ALTER COLUMN "status" SET DEFAULT 'REQUESTED';

-- 4) PaymentStatus: remove 'FAILED'
ALTER TABLE "Payment" ALTER COLUMN "status" DROP DEFAULT;
CREATE TYPE "PaymentStatus_new" AS ENUM ('PAID', 'PENDING');
ALTER TABLE "Payment" ALTER COLUMN "status" TYPE "PaymentStatus_new" USING ("status"::text::"PaymentStatus_new");
DROP TYPE "PaymentStatus";
ALTER TYPE "PaymentStatus_new" RENAME TO "PaymentStatus";
ALTER TABLE "Payment" ALTER COLUMN "status" SET DEFAULT 'PAID';

-- 5) Drop commission-rate columns on Product (sales-split artefacts)
ALTER TABLE "Product" DROP COLUMN IF EXISTS "consignorRate";
ALTER TABLE "Product" DROP COLUMN IF EXISTS "consigneeRate";

-- 6) Drop quantitySold on ConsignmentItem (customer-sales artefact)
ALTER TABLE "ConsignmentItem" DROP COLUMN IF EXISTS "quantitySold";

-- 7) Drop barcode column (unused artefact, not part of requirements)
ALTER TABLE "Product" DROP COLUMN IF EXISTS "barcode";

-- 8) Link payments to consignments so settlements trace back to a consignment
ALTER TABLE "Payment" ADD COLUMN "consignmentId" TEXT;
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_consignmentId_fkey"
  FOREIGN KEY ("consignmentId") REFERENCES "Consignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Payment_consignmentId_idx" ON "Payment"("consignmentId");

-- 9) Preserve financial/business history on account deletion
ALTER TABLE "Consignment" DROP CONSTRAINT "Consignment_consignorId_fkey";
ALTER TABLE "Consignment"
  ADD CONSTRAINT "Consignment_consignorId_fkey"
  FOREIGN KEY ("consignorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Consignment" DROP CONSTRAINT "Consignment_consigneeId_fkey";
ALTER TABLE "Consignment"
  ADD CONSTRAINT "Consignment_consigneeId_fkey"
  FOREIGN KEY ("consigneeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payment" DROP CONSTRAINT "Payment_payerId_fkey";
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_payerId_fkey"
  FOREIGN KEY ("payerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payment" DROP CONSTRAINT "Payment_receiverId_fkey";
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_receiverId_fkey"
  FOREIGN KEY ("receiverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;