CREATE TABLE "AdminSession" (
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("tokenHash")
);
CREATE INDEX "AdminSession_expiresAt_idx" ON "AdminSession" ("expiresAt");
ALTER TABLE "PaymentRefund" ADD COLUMN "baselineCents" INTEGER;

-- Keep historical records intact while requiring every new or moved slot
-- to have the stored duration and start on a Monterrey clock hour.
CREATE FUNCTION protect_appointment_interval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."durationMinutes" NOT BETWEEN 60 AND 720 OR NEW."durationMinutes" % 60 <> 0
    OR NEW."endsAt" <> NEW."startsAt" + make_interval(mins => NEW."durationMinutes")
    OR date_trunc('hour', NEW."startsAt" AT TIME ZONE 'America/Monterrey')
       <> NEW."startsAt" AT TIME ZONE 'America/Monterrey' THEN
    RAISE EXCEPTION 'Invalid appointment interval' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER appointment_interval_valid
  BEFORE INSERT OR UPDATE OF "startsAt", "endsAt", "durationMinutes" ON "Appointment"
  FOR EACH ROW EXECUTE FUNCTION protect_appointment_interval();
