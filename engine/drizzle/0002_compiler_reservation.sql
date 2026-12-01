ALTER TABLE garment_trial_calls ADD COLUMN operation TEXT NOT NULL DEFAULT 'legacy' CHECK(operation IN ('legacy','compiler'));
--> statement-breakpoint
CREATE UNIQUE INDEX garment_single_compiler_reservation ON garment_trial_calls(operation)
WHERE operation='compiler';
