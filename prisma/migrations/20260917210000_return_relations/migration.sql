-- Expose return requester/processor as relations so the UI can show WHO
-- requested / processed each returned-goods value.

-- 1) Add nullable FK fields and link them to User (keeps existing string ids).
ALTER TABLE "Return" ADD COLUMN "requestedByUser" TEXT;
ALTER TABLE "Return" ADD COLUMN "processedByUser" TEXT;

UPDATE "Return" SET "requestedByUser" = "requestedBy";

-- 2) Foreign keys (SetNull so users can be deleted without breaking history).
ALTER TABLE "Return" ADD CONSTRAINT "Return_requestedByUser_fkey" FOREIGN KEY ("requestedByUser") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Return" ADD CONSTRAINT "Return_processedByUser_fkey" FOREIGN KEY ("processedByUser") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Return_requestedByUser_idx" ON "Return"("requestedByUser");
CREATE INDEX "Return_processedByUser_idx" ON "Return"("processedByUser");