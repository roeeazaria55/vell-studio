CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY, sha TEXT NOT NULL, category TEXT NOT NULL CHECK(category IN ('upper','lower')),
 name TEXT NOT NULL, fit TEXT NOT NULL, color TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
 bytes INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('staged','reserved','processing','visual_review','accepted','rejected','uncertain','deleted')),
 created INTEGER NOT NULL, updated INTEGER NOT NULL, attempt INTEGER NOT NULL DEFAULT 0 CHECK(attempt IN (0,1)),
 quote REAL, cost REAL, report TEXT, layer_sha TEXT, occ_sha TEXT,
 UNIQUE(sha)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS favorites (id TEXT PRIMARY KEY, upper_id TEXT NOT NULL, lower_id TEXT NOT NULL, background TEXT NOT NULL, created INTEGER NOT NULL);
