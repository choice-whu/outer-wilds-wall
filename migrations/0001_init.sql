CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id TEXT NOT NULL UNIQUE,
  visitor_id TEXT NOT NULL,
  tag TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT '',
  isp TEXT NOT NULL DEFAULT '',
  colo TEXT NOT NULL DEFAULT '',
  lat REAL,
  lon REAL,
  device_type TEXT NOT NULL DEFAULT '',
  device_model TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  browser TEXT NOT NULL DEFAULT '',
  input_mode TEXT NOT NULL DEFAULT '',
  screen TEXT NOT NULL DEFAULT '',
  viewport TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  read_count INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_visits_created_at ON visits(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_visits_visitor_id ON visits(visitor_id);

CREATE TABLE IF NOT EXISTS visitor_labels (
  visitor_id TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
