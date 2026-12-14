UPDATE "hackathons"
SET "image_url" = NULL,
    "updated_at" = now()
WHERE "source" = 'reskilll'
  AND "source_id" = 'https://reskilll.com/hack/indiatouroftech'
  AND "image_url" IS NOT NULL
  AND (
    "image_url" ILIKE '%<!doctype%'
    OR "image_url" ILIKE '%<html%'
  );