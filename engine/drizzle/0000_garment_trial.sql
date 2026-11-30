-- Rows are permanent reservations, including ambiguous upstream failures.
CREATE TABLE garment_trial_calls (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL,
  input_digest TEXT NOT NULL,
  stage TEXT NOT NULL CHECK(stage IN ('product','try-on')),
  started_ms INTEGER NOT NULL,
  finished_ms INTEGER,
  result_key TEXT,
  usage_json TEXT,
  UNIQUE(user_id, input_digest, stage)
);
--> statement-breakpoint
CREATE TRIGGER garment_trial_ceiling BEFORE INSERT ON garment_trial_calls
WHEN (SELECT count(*) FROM garment_trial_calls) >= 10
BEGIN
  SELECT RAISE(ABORT, 'trial_limit');
END;
--> statement-breakpoint
CREATE TRIGGER garment_trial_keep BEFORE DELETE ON garment_trial_calls
BEGIN
  SELECT RAISE(ABORT, 'permanent_reservation');
END;
