ALTER TABLE "Service" ADD COLUMN "slug" TEXT,
  ADD COLUMN "details" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "preparation" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "coverGalleryId" TEXT;

-- Keep all existing service identifiers and preserve a readable slug when names are unique.
WITH names AS (
  SELECT id, COALESCE(NULLIF(trim(both '-' from left(regexp_replace(
    translate(lower(name), 'áéíóúüñàèìòùäëïöãõç', 'aeiouunaeiouaeioaoc'),
    '[^a-z0-9]+', '-', 'g'), 40)), ''), 'servicio') AS base
  FROM "Service"
), ranked AS (
  SELECT id, base, row_number() OVER (PARTITION BY base ORDER BY id) AS occurrence FROM names
)
UPDATE "Service" AS service SET "slug" = CASE
  WHEN ranked.occurrence = 1 THEN ranked.base
  ELSE ranked.base || '-servicio-' || service.id END
FROM ranked WHERE service.id = ranked.id;

ALTER TABLE "Service" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "Service_slug_key" ON "Service"("slug");
ALTER TABLE "Service" ADD CONSTRAINT "Service_coverGalleryId_fkey"
  FOREIGN KEY ("coverGalleryId") REFERENCES "GalleryImage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "HaircutStyle" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "details" TEXT NOT NULL DEFAULT '',
  "featured" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "position" INTEGER NOT NULL DEFAULT 0,
  "coverId" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "HaircutStyle_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "HaircutStyle_coverId_fkey" FOREIGN KEY ("coverId") REFERENCES "GalleryImage"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HaircutStyle_slug_key" ON "HaircutStyle"("slug");
CREATE INDEX "HaircutStyle_active_position_idx" ON "HaircutStyle"("active", "position");

CREATE TABLE "HaircutStyleService" (
  "haircutId" TEXT NOT NULL,
  "serviceId" TEXT NOT NULL,
  CONSTRAINT "HaircutStyleService_pkey" PRIMARY KEY ("haircutId", "serviceId"),
  CONSTRAINT "HaircutStyleService_haircutId_fkey" FOREIGN KEY ("haircutId") REFERENCES "HaircutStyle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "HaircutStyleService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HaircutStyleService_serviceId_idx" ON "HaircutStyleService"("serviceId");

CREATE TABLE "HaircutStyleMedia" (
  "haircutId" TEXT NOT NULL,
  "imageId" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "HaircutStyleMedia_pkey" PRIMARY KEY ("haircutId", "imageId"),
  CONSTRAINT "HaircutStyleMedia_haircutId_fkey" FOREIGN KEY ("haircutId") REFERENCES "HaircutStyle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "HaircutStyleMedia_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "GalleryImage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HaircutStyleMedia_imageId_idx" ON "HaircutStyleMedia"("imageId");

CREATE TABLE "ServiceMedia" (
  "serviceId" TEXT NOT NULL,
  "imageId" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ServiceMedia_pkey" PRIMARY KEY ("serviceId", "imageId"),
  CONSTRAINT "ServiceMedia_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ServiceMedia_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "GalleryImage"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ServiceMedia_imageId_idx" ON "ServiceMedia"("imageId");

INSERT INTO "HaircutStyle" ("id", "name", "slug", "active", "position", "updatedAt")
SELECT gen_random_uuid()::text, name, slug, true, position, CURRENT_TIMESTAMP
FROM (VALUES ('Wolfcut', 'wolfcut', 0), ('Mullet', 'mullet', 1), ('Shaggy', 'shaggy', 2), ('Modcut', 'modcut', 3),
  ('Pixie', 'pixie', 4), ('Bixie', 'bixie', 5), ('Scene', 'scene', 6), ('Mohawk', 'mohawk', 7),
  ('Warrior cut', 'warrior-cut', 8)) AS styles(name, slug, position)
ON CONFLICT ("slug") DO NOTHING;
