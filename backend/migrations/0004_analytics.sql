-- Unique daily visitors (hashed) and traffic sources for the admin dashboard.

CREATE TABLE IF NOT EXISTS visitors (
	day TEXT NOT NULL,
	visitor_hash TEXT NOT NULL,
	PRIMARY KEY (day, visitor_hash)
);

CREATE TABLE IF NOT EXISTS visit_sources (
	day TEXT NOT NULL,
	source TEXT NOT NULL,
	count INTEGER NOT NULL DEFAULT 0,
	PRIMARY KEY (day, source)
);
