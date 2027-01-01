ALTER TABLE jobs21 ADD COLUMN lease_sha TEXT;
--> statement-breakpoint
ALTER TABLE jobs21 ADD COLUMN lease_until INTEGER;
--> statement-breakpoint
ALTER TABLE jobs21 ADD COLUMN preflight_json TEXT;
--> statement-breakpoint
CREATE TABLE runner_heartbeat22 (id INTEGER PRIMARY KEY CHECK(id=1),seen INTEGER NOT NULL,mode TEXT NOT NULL);
