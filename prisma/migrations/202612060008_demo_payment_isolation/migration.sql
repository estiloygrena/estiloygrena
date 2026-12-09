ALTER TYPE "PaymentProvider" ADD VALUE 'DEMO';

ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "demo_payments_local_database"
  CHECK ("provider"::text <> 'DEMO' OR current_database() ~ '^estilo_demo(_[a-z0-9]+)?$');
