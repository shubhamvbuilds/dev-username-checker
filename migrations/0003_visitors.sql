-- One row per (UTC day, one-way visitor fingerprint). No IP or User-Agent is stored.
CREATE TABLE IF NOT EXISTS visitors (
  day TEXT NOT NULL,
  hash TEXT NOT NULL,
  PRIMARY KEY (day, hash)
) WITHOUT ROWID;
