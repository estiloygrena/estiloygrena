BEGIN;
SELECT pg_advisory_xact_lock(321681);
-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN     "businessRecipients" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "businessWhatsApp" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "customerWhatsApp" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reminderMinutes" INTEGER[] NOT NULL DEFAULT ARRAY[1440, 120]::INTEGER[];

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "consentAt" TIMESTAMPTZ(3),
ADD COLUMN     "consentSource" TEXT,
ADD COLUMN     "consentVersion" TEXT,
ADD COLUMN     "guestNonce" TEXT,
ADD COLUMN     "withdrawnAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "PaymentAttempt" ADD COLUMN     "flow" TEXT NOT NULL DEFAULT 'legacy';

-- AlterTable
ALTER TABLE "WebhookEvent" ADD COLUMN     "nextRun" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "retries" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "topic" TEXT NOT NULL DEFAULT 'payment';

-- CreateTable
CREATE TABLE "CardOrder" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "generation" INTEGER NOT NULL,
    "providerId" TEXT,
    "transactionId" TEXT,
    "method" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "nextRun" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CardOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationJob" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "recipient" TEXT NOT NULL,
    "recipientKey" TEXT,
    "business" BOOLEAN NOT NULL,
    "kind" TEXT NOT NULL,
    "dedupe" TEXT NOT NULL,
    "scheduledAt" TIMESTAMPTZ(3) NOT NULL,
    "nextRun" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "lease" TEXT,
    "providerId" TEXT,
    "lastError" TEXT,
    "sentAt" TIMESTAMPTZ(3),
    "deliveredAt" TIMESTAMPTZ(3),
    "readAt" TIMESTAMPTZ(3),

    CONSTRAINT "NotificationJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryEvent" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DeliveryEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CardOrder_providerId_key" ON "CardOrder"("providerId");

-- CreateIndex
CREATE UNIQUE INDEX "CardOrder_transactionId_key" ON "CardOrder"("transactionId");

-- CreateIndex
CREATE INDEX "CardOrder_state_nextRun_idx" ON "CardOrder"("state", "nextRun");

-- CreateIndex
CREATE UNIQUE INDEX "CardOrder_attemptId_generation_key" ON "CardOrder"("attemptId", "generation");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationJob_dedupe_key" ON "NotificationJob"("dedupe");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationJob_providerId_key" ON "NotificationJob"("providerId");

-- CreateIndex
CREATE INDEX "NotificationJob_recipientKey_idx" ON "NotificationJob"("recipientKey");

CREATE INDEX "NotificationJob_status_nextRun_idx" ON "NotificationJob"("status", "nextRun");

-- CreateIndex
CREATE INDEX "NotificationJob_appointmentId_revision_idx" ON "NotificationJob"("appointmentId", "revision");

-- CreateIndex
CREATE INDEX "DeliveryEvent_jobId_occurredAt_idx" ON "DeliveryEvent"("jobId", "occurredAt");

-- CreateIndex
CREATE INDEX "WebhookEvent_outcome_nextRun_idx" ON "WebhookEvent"("outcome", "nextRun");

-- AddForeignKey
ALTER TABLE "CardOrder" ADD CONSTRAINT "CardOrder_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CardOrder" ADD CONSTRAINT "CardOrder_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PaymentTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationJob" ADD CONSTRAINT "NotificationJob_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryEvent" ADD CONSTRAINT "DeliveryEvent_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "NotificationJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CardOrder" ADD CONSTRAINT "card_generation" CHECK ("generation" >= 0);
ALTER TABLE "NotificationJob" ADD CONSTRAINT "notification_attempts" CHECK ("attempts" >= 0);
-- Only the singleton's location and known legacy phrases. Leave custom policies and history intact.
UPDATE "BusinessSettings"
SET "address" = 'Gral. Plutarco Elías Calles 312-2, La Fuente, 67154 Guadalupe, N.L.',
    "mapEmbed" = 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3595.702631338661!2d-100.23888740000001!3d25.681150499999998!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x8662eb00694a3979%3A0xd8a886bc1beafee7!2sEstilo%20y%20Gre%C3%B1a!5e0!3m2!1ses-419!2smx!4v1797448067511!5m2!1ses-419!2smx',
    "directions" = 'https://www.google.com/maps/dir/?api=1&destination=25.6811505,-100.2388874',
    "privacy" = replace(regexp_replace("privacy",
      'Gral[.] Plutarco Elías Calles 3216, Riberas del Río, (67160 )?Guadalupe, (N[.]L[.]|Nuevo León(, México)?)',
      'Gral. Plutarco Elías Calles 312-2, La Fuente, 67154 Guadalupe, N.L., México', 'g'),
      'Mercado Pago procesa el cobro en su sitio', 'Mercado Pago procesa el cobro en su formulario seguro'),
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 1;
COMMIT;
