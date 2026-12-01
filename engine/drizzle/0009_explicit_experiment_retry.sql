ALTER TABLE quality_experiment ADD COLUMN retry_of TEXT;
--> statement-breakpoint
DROP INDEX quality_first_trial_profile;
--> statement-breakpoint
CREATE UNIQUE INDEX quality_first_trial_profile ON quality_experiment(profile)
WHERE first_trial=1 AND reserved IS NOT NULL AND retry_of IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX quality_one_retry ON quality_experiment(owner,retry_of) WHERE retry_of IS NOT NULL;
