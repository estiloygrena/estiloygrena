-- Prisma's PostgreSQL adapter encodes Date arguments as UTC wall time and
-- expects UTC when reading timestamptz values. New connections inherit this setting.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET TimeZone TO %L', current_database(), 'UTC');
END;
$$;
