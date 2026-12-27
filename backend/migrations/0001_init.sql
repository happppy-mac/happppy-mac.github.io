-- MQA MacLite backend schema.
-- Apply with: cf d1 migrations apply <database-id> --dir migrations --remote

CREATE TABLE IF NOT EXISTS messages (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL,
	email TEXT NOT NULL,
	subject TEXT NOT NULL DEFAULT '',
	message TEXT NOT NULL,
	ip_hash TEXT,
	status TEXT NOT NULL DEFAULT 'new',
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);
CREATE INDEX IF NOT EXISTS idx_messages_ip_created ON messages(ip_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_status ON messages(status);

CREATE TABLE IF NOT EXISTS app_stats (
	slug TEXT PRIMARY KEY,
	downloads INTEGER NOT NULL DEFAULT 0,
	updated_at TEXT NOT NULL
);

-- Fixed-window counters for rate limiting (admin login failures, downloads).
-- Each key looks like "<prefix>:<id>:<window_start_ms>"; expired rows are pruned automatically.
CREATE TABLE IF NOT EXISTS rate_limits (
	key TEXT PRIMARY KEY,
	count INTEGER NOT NULL DEFAULT 0,
	window_end INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window_end ON rate_limits(window_end);
