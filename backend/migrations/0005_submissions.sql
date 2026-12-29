-- Community app submissions (user center uploads + AI / admin review).

CREATE TABLE IF NOT EXISTS submissions (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	slug TEXT NOT NULL UNIQUE,
	user_id INTEGER NOT NULL,
	name TEXT NOT NULL,
	tagline TEXT NOT NULL DEFAULT '',
	category TEXT NOT NULL DEFAULT 'Utilities',
	version TEXT NOT NULL DEFAULT '',
	size TEXT NOT NULL DEFAULT '',
	min_macos TEXT NOT NULL DEFAULT '',
	description TEXT NOT NULL DEFAULT '',
	icon_key TEXT,
	screenshot_keys TEXT NOT NULL DEFAULT '[]',
	file_key TEXT,
	file_name TEXT,
	download_url TEXT,
	status TEXT NOT NULL DEFAULT 'pending',
	admin_note TEXT NOT NULL DEFAULT '',
	ai_decision TEXT,
	ai_score INTEGER,
	ai_reason TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	reviewed_at TEXT,
	FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_submissions_user ON submissions(user_id);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);
