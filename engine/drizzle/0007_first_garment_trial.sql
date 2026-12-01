CREATE TABLE first_garment_trial (owner TEXT PRIMARY KEY, approved_ms INTEGER NOT NULL, budget_cents INTEGER NOT NULL);
--> statement-breakpoint
ALTER TABLE quality_experiment ADD COLUMN first_trial INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE UNIQUE INDEX quality_first_trial_profile ON quality_experiment(profile) WHERE first_trial=1 AND reserved IS NOT NULL;
