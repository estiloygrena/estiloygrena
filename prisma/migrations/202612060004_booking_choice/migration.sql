ALTER TABLE "Service" ADD COLUMN "allowShopAlternative" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Appointment" ADD COLUMN "termsAcceptedAt" TIMESTAMPTZ(3);
