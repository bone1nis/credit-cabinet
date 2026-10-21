-- Apply before running the version that maps Applications.Navigator.
-- Existing EnsureCreated databases are not upgraded by application startup.
BEGIN;
ALTER TABLE "Applications" ADD COLUMN IF NOT EXISTS "Navigator" text NULL;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'Applications'
          AND column_name = 'Navigator' AND data_type = 'text' AND is_nullable = 'YES'
    ) THEN
        RAISE EXCEPTION 'Applications.Navigator must be nullable text';
    END IF;
END $$;
COMMIT;
