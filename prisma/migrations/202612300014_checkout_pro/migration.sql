BEGIN;
SELECT pg_advisory_xact_lock(321681);
ALTER TABLE "Service" ADD COLUMN "allowFullAlternative" boolean NOT NULL DEFAULT false;
ALTER TABLE "PaymentAttempt" ADD COLUMN snapshot jsonb;
ALTER TABLE "PaymentTransaction" ADD COLUMN "providerPaymentId" text, ADD COLUMN disputed boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "PaymentTransaction_providerPaymentId_key" ON "PaymentTransaction"("providerPaymentId");
ALTER TABLE "CardOrder" ADD COLUMN "checkoutUrl" text;
CREATE FUNCTION protect_payment_terms() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."appointmentId", NEW."amountCents", NEW.snapshot)
      IS DISTINCT FROM (OLD."appointmentId", OLD."amountCents", OLD.snapshot) THEN
    RAISE EXCEPTION 'Immutable payment terms';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payment_terms BEFORE UPDATE ON "PaymentAttempt" FOR EACH ROW EXECUTE FUNCTION protect_payment_terms();
CREATE TABLE "ServiceChange" (
  id text PRIMARY KEY, "appointmentId" text NOT NULL REFERENCES "Appointment"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  revision integer NOT NULL, before jsonb NOT NULL, after jsonb NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("appointmentId", revision)
);
-- A service substitution must have its own exact history entry. Lock the original checkout independently.
CREATE OR REPLACE FUNCTION protect_appointment_snapshot() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF (NEW."serviceId", NEW."serviceName", NEW."durationMinutes", NEW."priceCents", NEW."requiredCents")
      IS DISTINCT FROM (OLD."serviceId", OLD."serviceName", OLD."durationMinutes", OLD."priceCents", OLD."requiredCents") AND NOT (
    OLD.status = 'CONFIRMED' AND NEW.status = 'CONFIRMED' AND NEW."serviceId" <> OLD."serviceId" AND
    NEW."calendarSequence" = OLD."calendarSequence" + 1 AND EXISTS (
      SELECT FROM "ServiceChange" c WHERE c."appointmentId" = OLD.id AND c.revision = NEW."calendarSequence"
        AND c.before = jsonb_build_array(OLD."serviceId", OLD."serviceName", OLD."durationMinutes", OLD."priceCents", OLD."requiredCents")
        AND c.after = jsonb_build_array(NEW."serviceId", NEW."serviceName", NEW."durationMinutes", NEW."priceCents", NEW."requiredCents")
    )
  ) THEN RAISE EXCEPTION 'Appointment price and service snapshots are immutable'; END IF;
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'HELD' AND NEW.status IN ('CONFIRMED', 'CANCELLED', 'EXPIRED')) OR
    (OLD.status = 'CONFIRMED' AND NEW.status IN ('COMPLETED', 'CANCELLED', 'NO_SHOW'))
  ) THEN RAISE EXCEPTION 'Invalid appointment status change'; END IF;
  RETURN NEW;
END;
$$;
COMMIT;
