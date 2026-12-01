CREATE TABLE quality_experiment (
  owner TEXT NOT NULL, id TEXT NOT NULL, profile TEXT NOT NULL, mime TEXT NOT NULL,
  created INTEGER NOT NULL, reserved INTEGER, ceiling_cents INTEGER,
  model TEXT, prompt TEXT, completed INTEGER, provider_id TEXT, usage_json TEXT, failure TEXT,
  review_json TEXT, PRIMARY KEY(owner,id)
);
