-- Two-step sign-up: email verification code before the account is created.
CREATE TABLE IF NOT EXISTS pending_registrations (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	email TEXT NOT NULL UNIQUE,
	name TEXT NOT NULL,
	password_hash TEXT NOT NULL,
	code_hash TEXT NOT NULL,
	attempts INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL,
	last_sent_at TEXT NOT NULL,
	expires_at TEXT NOT NULL
);
