CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment"
  ADD CONSTRAINT "appointment_positive_interval" CHECK ("endsAt" > "startsAt"),
  ADD CONSTRAINT "appointment_amounts" CHECK ("priceCents" >= 0 AND "requiredCents" BETWEEN 0 AND "priceCents"),
  ADD CONSTRAINT "hold_expiration" CHECK (status <> 'HELD' OR "expiresAt" IS NOT NULL),
  ADD CONSTRAINT "appointment_barber_no_overlap" EXCLUDE USING gist
    ("barberId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
    WHERE (status IN ('HELD', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'));

ALTER TABLE "Service"
  ADD CONSTRAINT "service_duration_hours" CHECK ("durationMinutes" BETWEEN 60 AND 720 AND "durationMinutes" % 60 = 0),
  ADD CONSTRAINT "service_price" CHECK ("priceCents" >= 0 OR "priceCents" IS NULL);
ALTER TABLE "BusinessHours"
  ADD CONSTRAINT "business_hours_valid" CHECK (weekday BETWEEN 0 AND 6 AND "startMinute" >= 0 AND "endMinute" <= 1440 AND "startMinute" < "endMinute");
ALTER TABLE "BarberWorkingHours"
  ADD CONSTRAINT "barber_hours_valid" CHECK (weekday BETWEEN 0 AND 6 AND "startMinute" >= 0 AND "endMinute" <= 1440 AND "startMinute" < "endMinute");
ALTER TABLE "BlockedPeriod"
  ADD CONSTRAINT "block_positive_interval" CHECK ("endsAt" > "startsAt");
ALTER TABLE "PaymentTransaction"
  ADD CONSTRAINT "transaction_amounts" CHECK ("amountCents" > 0 AND "refundedCents" BETWEEN 0 AND "amountCents");
ALTER TABLE "PaymentRefund"
  ADD CONSTRAINT "refund_positive_amount" CHECK ("amountCents" > 0);
ALTER TABLE "GalleryImage"
  ADD CONSTRAINT "gallery_image_source" CHECK ("assetId" IS NOT NULL OR "localPath" IS NOT NULL),
  ADD CONSTRAINT "gallery_focal_point" CHECK ("focalX" BETWEEN 0 AND 100 AND "focalY" BETWEEN 0 AND 100);

CREATE FUNCTION protect_appointment_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."serviceId", NEW."serviceName", NEW."durationMinutes", NEW."priceCents", NEW."requiredCents")
      IS DISTINCT FROM (OLD."serviceId", OLD."serviceName", OLD."durationMinutes", OLD."priceCents", OLD."requiredCents") THEN
    RAISE EXCEPTION 'Appointment price and service snapshots are immutable';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'HELD' AND NEW.status IN ('CONFIRMED', 'CANCELLED', 'EXPIRED')) OR
    (OLD.status = 'CONFIRMED' AND NEW.status IN ('COMPLETED', 'CANCELLED', 'NO_SHOW'))
  ) THEN
    RAISE EXCEPTION 'Invalid appointment status change';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER appointment_snapshot_and_lifecycle
  BEFORE UPDATE ON "Appointment" FOR EACH ROW EXECUTE FUNCTION protect_appointment_snapshot();
