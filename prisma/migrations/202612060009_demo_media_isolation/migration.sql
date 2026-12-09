CREATE TABLE "DemoMedia" (
  "assetId" TEXT PRIMARY KEY REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "data" BYTEA NOT NULL,
  CONSTRAINT "demo_media_local_database" CHECK (current_database() ~ '^estilo_demo(_[a-z0-9]+)?$'),
  CONSTRAINT "demo_media_size" CHECK (octet_length("data") BETWEEN 1 AND 3700000)
);
