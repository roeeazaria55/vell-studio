ALTER TABLE garment_trial_calls ADD COLUMN state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','processing','completed','failed'));
--> statement-breakpoint
ALTER TABLE garment_trial_calls ADD COLUMN checkpoint TEXT NOT NULL DEFAULT 'reserved';
--> statement-breakpoint
ALTER TABLE garment_trial_calls ADD COLUMN provider_request_id TEXT;
--> statement-breakpoint
UPDATE garment_trial_calls SET state=CASE WHEN result_key IS NULL THEN 'failed' ELSE 'completed' END, checkpoint=CASE WHEN result_key IS NULL THEN 'legacy_unchecked' ELSE 'stored' END;
