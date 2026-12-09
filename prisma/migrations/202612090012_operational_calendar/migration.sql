BEGIN;

SELECT pg_advisory_xact_lock(321681);

ALTER TABLE "BusinessSettings"
  ADD COLUMN "startIntervalMinutes" INTEGER NOT NULL DEFAULT 60,
  ADD COLUMN "preparationMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "cleanupMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "business_booking_intervals" CHECK (
    "startIntervalMinutes" IN (15, 30, 60) AND "preparationMinutes" BETWEEN 0 AND 120 AND "cleanupMinutes" BETWEEN 0 AND 120
  );

ALTER TABLE "Barber"
  ADD COLUMN "inheritBusinessHours" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "coverGalleryId" TEXT REFERENCES "GalleryImage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Appointment"
  ADD COLUMN "preparationMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "cleanupMinutes" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "appointment_buffers_valid" CHECK ("preparationMinutes" BETWEEN 0 AND 120 AND "cleanupMinutes" BETWEEN 0 AND 120),
  ADD CONSTRAINT "appointment_barber_buffered_no_overlap" EXCLUDE USING gist (
    "barberId" WITH =,
    tsrange(
      ("startsAt" AT TIME ZONE 'UTC') - make_interval(mins => "preparationMinutes"),
      ("endsAt" AT TIME ZONE 'UTC') + make_interval(mins => "cleanupMinutes"),
      '[)'
    ) WITH &&
  ) WHERE (status IN ('HELD', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'));

CREATE OR REPLACE FUNCTION protect_appointment_interval() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE local_start timestamp := NEW."startsAt" AT TIME ZONE 'America/Monterrey';
BEGIN
  IF NEW."durationMinutes" NOT BETWEEN 30 AND 720 OR NEW."durationMinutes" % 30 <> 0
    OR NEW."endsAt" <> NEW."startsAt" + make_interval(mins => NEW."durationMinutes")
    OR date_trunc('minute', local_start) <> local_start
    OR extract(minute FROM local_start)::integer % 15 <> 0 THEN
    RAISE EXCEPTION 'Invalid appointment interval' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION protect_appointment_buffers() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."preparationMinutes", NEW."cleanupMinutes")
    IS DISTINCT FROM (OLD."preparationMinutes", OLD."cleanupMinutes") THEN
    RAISE EXCEPTION 'Appointment buffer snapshots are immutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER appointment_buffers_immutable
  BEFORE UPDATE OF "preparationMinutes", "cleanupMinutes" ON "Appointment"
  FOR EACH ROW EXECUTE FUNCTION protect_appointment_buffers();

ALTER TABLE "GalleryImage"
  ADD COLUMN caption TEXT NOT NULL DEFAULT '',
  ADD COLUMN featured BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "HaircutRelation" (
  "haircutId" TEXT NOT NULL REFERENCES "HaircutStyle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "relatedId" TEXT NOT NULL REFERENCES "HaircutStyle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("haircutId", "relatedId"),
  CHECK ("haircutId" <> "relatedId")
);
CREATE INDEX "HaircutRelation_relatedId_idx" ON "HaircutRelation" ("relatedId");

-- Set the first operational calendar to half-hour starts. The initializer is one-time.
UPDATE "BusinessSettings" SET "startIntervalMinutes" = 30
WHERE id = 1 AND EXISTS (SELECT FROM "AdminAuditLog" WHERE action = 'settings.open-booking.bootstrap');

UPDATE "Barber" AS resource SET "inheritBusinessHours" = true
WHERE resource.name = (SELECT name FROM "BusinessSettings" WHERE id = 1)
  AND (SELECT count(*) FROM "Barber") = 1
  AND EXISTS (SELECT FROM "AdminAuditLog" WHERE action = 'settings.open-booking.bootstrap')
  AND NOT EXISTS (
    (SELECT weekday, "startMinute", "endMinute" FROM "BarberWorkingHours" WHERE "barberId" = resource.id
    EXCEPT SELECT weekday, "startMinute", "endMinute" FROM "BusinessHours")
    UNION ALL
    (SELECT weekday, "startMinute", "endMinute" FROM "BusinessHours"
    EXCEPT SELECT weekday, "startMinute", "endMinute" FROM "BarberWorkingHours" WHERE "barberId" = resource.id)
  );

COMMIT;
