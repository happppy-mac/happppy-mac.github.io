-- Staged updates for already-published community apps.
-- The published version stays live while an update waits for AI / admin review.
CREATE TABLE IF NOT EXISTS submission_updates (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	submission_id INTEGER NOT NULL,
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
	package_info TEXT NOT NULL DEFAULT '',
	status TEXT NOT NULL DEFAULT 'pending',
	admin_note TEXT NOT NULL DEFAULT '',
	ai_decision TEXT,
	ai_score INTEGER,
	ai_reason TEXT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	reviewed_at TEXT,
	FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_submission_updates_submission ON submission_updates(submission_id);
CREATE INDEX IF NOT EXISTS idx_submission_updates_status ON submission_updates(status);
