-- Preserve bookable 30- and 90-minute services from the existing catalog.
-- Customers still start on the hour and the full interval is protected.
ALTER TABLE "Service" DROP CONSTRAINT "service_duration_hours",
  ADD CONSTRAINT "service_duration_half_hours" CHECK ("durationMinutes" BETWEEN 30 AND 720 AND "durationMinutes" % 30 = 0);

CREATE OR REPLACE FUNCTION protect_appointment_interval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."durationMinutes" NOT BETWEEN 30 AND 720 OR NEW."durationMinutes" % 30 <> 0
    OR NEW."endsAt" <> NEW."startsAt" + make_interval(mins => NEW."durationMinutes")
    OR date_trunc('hour', NEW."startsAt" AT TIME ZONE 'America/Monterrey')
       <> NEW."startsAt" AT TIME ZONE 'America/Monterrey' THEN
    RAISE EXCEPTION 'Invalid appointment interval' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
