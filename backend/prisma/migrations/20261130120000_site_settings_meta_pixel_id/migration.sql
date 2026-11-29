-- AlterTable
ALTER TABLE "site_settings" ADD COLUMN     "meta_pixel_id" VARCHAR(32);


-- Seed the initial Meta Pixel ID so tracking is live right after deploy (admin can change or
-- clear it later in Admin → Paid system). Creates the settings row with its defaults if missing.
INSERT INTO "site_settings" ("id", "meta_pixel_id", "updated_at")
VALUES ('default', '1309234254262917', NOW())
ON CONFLICT ("id") DO UPDATE SET "meta_pixel_id" = EXCLUDED."meta_pixel_id";
