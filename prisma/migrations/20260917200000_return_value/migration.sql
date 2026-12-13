-- Add monetary value to Return records so outstanding balances can be reduced
-- by the value of returned (unsold) goods.

-- 1) Add column with a safe default.
ALTER TABLE "Return" ADD COLUMN "value" DECIMAL(10, 2) NOT NULL DEFAULT 0;

-- 2) Backfill existing returns using the unit price of the linked consignment
--    item (falling back to the product's current unit price).
UPDATE "Return" AS r
SET "value" = r.quantity * COALESCE(
  (
    SELECT ci."unitPrice"
    FROM "ConsignmentItem" AS ci
    WHERE ci."consignmentId" = r."consignmentId"
      AND ci."productId" = r."productId"
    LIMIT 1
  ),
  p."unitPrice"
)
FROM "Product" AS p
WHERE p."id" = r."productId";

-- 3) In the rare case a return has no product, make sure it still has a value.
UPDATE "Return" AS r
SET "value" = COALESCE(r."value", 0)
WHERE r."productId" NOT IN (SELECT "id" FROM "Product");

ALTER TABLE "Return" ALTER COLUMN "value" DROP DEFAULT;