BEGIN;

SELECT pg_advisory_xact_lock(321681);

-- Update the previous sample schedule in existing local previews.
UPDATE "BusinessHours"
SET weekday = CASE WHEN weekday = 2 THEN 1 ELSE weekday END,
    "startMinute" = CASE WHEN weekday = 0 THEN 720 ELSE 660 END,
    "endMinute" = CASE weekday WHEN 0 THEN 1020 WHEN 6 THEN 1080 ELSE 1200 END
WHERE current_database() ~ '^estilo_demo(_[a-z0-9]+)?$'
  AND (SELECT count(*) = 6 AND count(DISTINCT weekday) = 6
    AND bool_and(weekday IN (0, 2, 3, 4, 5, 6) AND "startMinute" = 600
      AND "endMinute" = CASE WHEN weekday = 0 THEN 960 ELSE 1140 END)
    FROM "BusinessHours");

UPDATE "BarberWorkingHours"
SET weekday = CASE WHEN weekday = 2 THEN 1 ELSE weekday END,
    "startMinute" = CASE WHEN weekday = 0 THEN 720 ELSE 660 END,
    "endMinute" = CASE weekday WHEN 0 THEN 1020 WHEN 6 THEN 1080 ELSE 1200 END
WHERE current_database() ~ '^estilo_demo(_[a-z0-9]+)?$'
  AND "barberId" IN (
    SELECT "barberId" FROM "BarberWorkingHours"
    WHERE "barberId" IN ('28eae2df-f5ba-40ed-aa43-72fcd038ed81', 'debd9212-b2c9-4955-9d15-da07e852c1eb')
    GROUP BY "barberId"
    HAVING count(*) = 6 AND count(DISTINCT weekday) = 6
      AND bool_and(weekday IN (0, 2, 3, 4, 5, 6) AND "startMinute" = 600
        AND "endMinute" = CASE WHEN weekday = 0 THEN 960 ELSE 1140 END)
  );

-- Preserve schedules that have already been set by the administrator, including an explicit closure.
INSERT INTO "BusinessHours" (id, weekday, "startMinute", "endMinute")
SELECT gen_random_uuid()::text, weekday, opens, closes
FROM (VALUES (0, 720, 1020), (1, 660, 1200), (3, 660, 1200), (4, 660, 1200), (5, 660, 1200), (6, 660, 1080)) AS hours(weekday, opens, closes)
WHERE NOT EXISTS (SELECT FROM "BusinessHours")
  AND NOT EXISTS (SELECT FROM "AdminAuditLog" WHERE action = 'schedule.weekly' AND "targetId" IS NULL);

COMMIT;
