import { env } from "cloudflare:workers";
import { SCHEMA_SQL } from "./schema.ts";

export type MessageStatus = "new" | "read";

export type MessageRow = {
	id: number;
	name: string;
	email: string;
	subject: string;
	message: string;
	status: MessageStatus;
	created_at: string;
};

export type DownloadRow = {
	slug: string;
	downloads: number;
	updated_at: string;
};

/**
 * Local development / tests run against a fresh simulated D1 database.
 * Production applies migrations/0001_init.sql instead.
 */
export async function ensureDevSchema(): Promise<void> {
	if (env.LOCAL_DEV !== "true") return;
	const statements = SCHEMA_SQL.split("\n")
		.filter((line) => !line.trim().startsWith("--"))
		.join("\n")
		.split(";")
		.map((statement) => statement.trim())
		.filter(Boolean);
	for (const statement of statements) {
		try {
			await env.DB.prepare(statement).run();
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			// ALTER TABLE ADD COLUMN is not idempotent, and local dev re-checks
			// the schema on every request.
			if (/duplicate column name/i.test(message)) continue;
			throw error;
		}
	}
}

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
	const parsed = Number.parseInt(raw ?? "", 10);
	if (!Number.isFinite(parsed)) return fallback;
	return Math.min(max, Math.max(min, parsed));
}

export function contactRateLimit(): number {
	return clampInt(env.CONTACT_RATE_LIMIT_PER_HOUR, 5, 1, 100);
}

export function downloadRateLimit(): number {
	return clampInt(env.DOWNLOAD_RATE_LIMIT_PER_HOUR, 30, 1, 500);
}

export function adminFailLimit(): number {
	return clampInt(env.ADMIN_FAIL_LIMIT, 10, 1, 100);
}

export function adminFailWindowMs(): number {
	return clampInt(env.ADMIN_FAIL_WINDOW_MINUTES, 15, 1, 1440) * 60 * 1000;
}

export function registerRateLimit(): number {
	return clampInt(env.REGISTER_RATE_LIMIT_PER_HOUR, 10, 1, 100);
}

export function loginFailLimit(): number {
	return clampInt(env.LOGIN_FAIL_LIMIT, 10, 1, 100);
}

export function loginFailWindowMs(): number {
	return clampInt(env.LOGIN_FAIL_WINDOW_MINUTES, 15, 1, 1440) * 60 * 1000;
}

/** Slugs of real apps (from content/apps.json). Anything else is refused for download stats. */
export function allowedAppSlugs(): string[] {
	const raw = env.ALLOWED_APP_SLUGS ?? "";
	return raw
		.split(",")
		.map((slug) => slug.trim().toLowerCase())
		.filter((slug) => /^[a-z0-9][a-z0-9-]{0,63}$/.test(slug));
}

function rateWindow(prefix: string, id: string, windowMs: number) {
	const now = Date.now();
	const windowStart = Math.floor(now / windowMs) * windowMs;
	return {
		key: `${prefix}:${id}:${windowStart}`,
		windowEnd: windowStart + windowMs,
	};
}

/** Current count in the active fixed window (does not increment). */
export async function getRateCount(prefix: string, id: string, windowMs: number): Promise<number> {
	const { key } = rateWindow(prefix, id, windowMs);
	const row = await env.DB.prepare("SELECT count FROM rate_limits WHERE key = ?")
		.bind(key)
		.first<{ count: number }>();
	return row?.count ?? 0;
}

/**
 * Count one hit in the active fixed window. Returns allowed=false once the
 * limit is reached; the count is capped at the limit by the upsert condition.
 */
export async function consumeRateLimit(
	prefix: string,
	id: string,
	limit: number,
	windowMs: number,
): Promise<{ allowed: boolean; count: number; retryAfterSeconds: number }> {
	const { key, windowEnd } = rateWindow(prefix, id, windowMs);
	const now = Date.now();
	const [upsert] = await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO rate_limits (key, count, window_end)
			 VALUES (?, 1, ?)
			 ON CONFLICT(key) DO UPDATE SET count = count + 1
			 WHERE count < ?`,
		).bind(key, windowEnd, limit),
		// Prune windows that have already expired so the table stays small.
		env.DB.prepare("DELETE FROM rate_limits WHERE window_end <= ?").bind(now),
	]);
	const count = await getRateCount(prefix, id, windowMs);
	return {
		allowed: (upsert.meta.changes ?? 0) > 0,
		count,
		retryAfterSeconds: Math.max(1, Math.ceil((windowEnd - now) / 1000)),
	};
}

export async function countMessagesSince(ipHash: string, sinceIso: string): Promise<number> {
	const row = await env.DB.prepare(
		"SELECT COUNT(*) AS count FROM messages WHERE ip_hash = ? AND created_at >= ?",
	)
		.bind(ipHash, sinceIso)
		.first<{ count: number }>();
	return row?.count ?? 0;
}

export async function insertMessage(input: {
	name: string;
	email: string;
	subject: string;
	message: string;
	ipHash: string;
	createdAt: string;
}): Promise<number> {
	const result = await env.DB.prepare(
		`INSERT INTO messages (name, email, subject, message, ip_hash, status, created_at)
		 VALUES (?, ?, ?, ?, ?, 'new', ?)`,
	)
		.bind(input.name, input.email, input.subject, input.message, input.ipHash, input.createdAt)
		.run();
	return Number(result.meta.last_row_id);
}

export async function incrementDownload(slug: string): Promise<number> {
	const row = await env.DB.prepare(
		`INSERT INTO app_stats (slug, downloads, updated_at)
		 VALUES (?, 1, ?)
		 ON CONFLICT(slug) DO UPDATE SET
		   downloads = downloads + 1,
		   updated_at = excluded.updated_at
		 RETURNING downloads`,
	)
		.bind(slug, new Date().toISOString())
		.first<{ downloads: number }>();
	return row?.downloads ?? 1;
}

export async function getDownload(slug: string): Promise<number> {
	const row = await env.DB.prepare("SELECT downloads FROM app_stats WHERE slug = ?")
		.bind(slug)
		.first<{ downloads: number }>();
	return row?.downloads ?? 0;
}

export async function listDownloads(): Promise<DownloadRow[]> {
	const result = await env.DB.prepare(
		"SELECT slug, downloads, updated_at FROM app_stats ORDER BY downloads DESC, slug ASC",
	).all<DownloadRow>();
	return result.results ?? [];
}

export async function listMessages(options: {
	status: "all" | MessageStatus;
	limit: number;
	offset: number;
}): Promise<MessageRow[]> {
	const base = "SELECT id, name, email, subject, message, status, created_at FROM messages";
	const order = " ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?";
	const statement =
		options.status === "all"
			? env.DB.prepare(base + order).bind(options.limit, options.offset)
			: env.DB.prepare(`${base} WHERE status = ?${order}`).bind(
					options.status,
					options.limit,
					options.offset,
				);
	const result = await statement.all<MessageRow>();
	return result.results ?? [];
}

export async function messageCounts(): Promise<{ total: number; unread: number }> {
	const row = await env.DB.prepare(
		`SELECT COUNT(*) AS total,
		        COALESCE(SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END), 0) AS unread
		   FROM messages`,
	).first<{ total: number; unread: number }>();
	return { total: row?.total ?? 0, unread: row?.unread ?? 0 };
}

export async function markMessageRead(id: number): Promise<boolean> {
	const result = await env.DB.prepare("UPDATE messages SET status = 'read' WHERE id = ?")
		.bind(id)
		.run();
	return (result.meta.changes ?? 0) > 0;
}

export async function deleteMessage(id: number): Promise<boolean> {
	const result = await env.DB.prepare("DELETE FROM messages WHERE id = ?").bind(id).run();
	return (result.meta.changes ?? 0) > 0;
}

// ---------- User accounts ----------

export type UserRow = {
	id: number;
	email: string;
	name: string;
	password_hash: string;
	created_at: string;
	email_verified: number;
	github_id: string | null;
};

export type PublicUser = {
	id: number;
	name: string;
	email: string;
	createdAt: string;
	emailVerified: boolean;
};

type UserPublicColumns = Pick<UserRow, "id" | "name" | "email" | "created_at" | "email_verified">;

export function toPublicUser(row: UserPublicColumns): PublicUser {
	return {
		id: row.id,
		name: row.name,
		email: row.email,
		createdAt: row.created_at,
		emailVerified: !!row.email_verified,
	};
}

const USER_COLUMNS = "id, email, name, password_hash, created_at, email_verified, github_id";

export async function findUserByEmail(email: string): Promise<UserRow | null> {
	return await env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ? LIMIT 1`)
		.bind(email)
		.first<UserRow>();
}

export async function findUserById(id: number): Promise<UserRow | null> {
	return await env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ? LIMIT 1`)
		.bind(id)
		.first<UserRow>();
}

export async function findUserByGithubId(githubId: string): Promise<UserRow | null> {
	return await env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE github_id = ? LIMIT 1`)
		.bind(githubId)
		.first<UserRow>();
}

export async function updateUserName(id: number, name: string): Promise<PublicUser | null> {
	await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, id).run();
	const row = await env.DB.prepare(
		"SELECT id, name, email, created_at, email_verified FROM users WHERE id = ?",
	)
		.bind(id)
		.first<UserPublicColumns>();
	return row ? toPublicUser(row) : null;
}

export async function setEmailVerified(userId: number): Promise<void> {
	await env.DB.prepare("UPDATE users SET email_verified = 1 WHERE id = ?").bind(userId).run();
}

export async function linkGithubUser(userId: number, githubId: string): Promise<void> {
	await env.DB.prepare("UPDATE users SET github_id = ?, email_verified = 1 WHERE id = ?")
		.bind(githubId, userId)
		.run();
}

export async function deleteAllUserSessions(userId: number): Promise<void> {
	await env.DB.prepare("DELETE FROM user_sessions WHERE user_id = ?").bind(userId).run();
}

export async function updateUserPassword(id: number, passwordHash: string): Promise<void> {
	await env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
		.bind(passwordHash, id)
		.run();
}

/** Sign out every device except the current session (used after a password change). */
export async function deleteOtherUserSessions(
	userId: number,
	keepSessionId: number,
): Promise<void> {
	await env.DB.prepare("DELETE FROM user_sessions WHERE user_id = ? AND id <> ?")
		.bind(userId, keepSessionId)
		.run();
}

export async function deleteUserAccount(userId: number): Promise<void> {
	await env.DB.batch([
		env.DB.prepare("DELETE FROM user_sessions WHERE user_id = ?").bind(userId),
		env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId),
	]);
}

/** Account created through GitHub OAuth: no usable password until the user resets it. */
export async function createGithubUser(input: {
	name: string;
	email: string;
	githubId: string;
	createdAt: string;
}): Promise<UserRow> {
	const result = await env.DB.prepare(
		`INSERT INTO users (email, name, password_hash, created_at, email_verified, github_id)
		 VALUES (?, ?, '', ?, 1, ?)`,
	)
		.bind(input.email, input.name, input.createdAt, input.githubId)
		.run();
	return {
		id: Number(result.meta.last_row_id),
		email: input.email,
		name: input.name,
		password_hash: "",
		created_at: input.createdAt,
		email_verified: 1,
		github_id: input.githubId,
	};
}

export async function createUser(input: {
	name: string;
	email: string;
	passwordHash: string;
	createdAt: string;
}): Promise<UserRow> {
	const result = await env.DB.prepare(
		"INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)",
	)
		.bind(input.email, input.name, input.passwordHash, input.createdAt)
		.run();
	return {
		id: Number(result.meta.last_row_id),
		email: input.email,
		name: input.name,
		password_hash: input.passwordHash,
		created_at: input.createdAt,
		email_verified: 0,
		github_id: null,
	};
}

export async function createUserSession(
	userId: number,
	tokenHash: string,
	createdAt: string,
	expiresAt: string,
): Promise<void> {
	await env.DB.prepare(
		`INSERT INTO user_sessions (token_hash, user_id, created_at, expires_at, last_seen_at)
		 VALUES (?, ?, ?, ?, ?)`,
	)
		.bind(tokenHash, userId, createdAt, expiresAt, createdAt)
		.run();
}

export type UserSessionRow = {
	session_id: number;
	expires_at: string;
	id: number;
	email: string;
	name: string;
	created_at: string;
	email_verified: number;
};

export async function findUserSession(tokenHash: string): Promise<UserSessionRow | null> {
	return await env.DB.prepare(
		`SELECT s.id AS session_id,
		        s.expires_at AS expires_at,
		        u.id AS id,
		        u.email AS email,
		        u.name AS name,
		        u.created_at AS created_at,
		        u.email_verified AS email_verified
		   FROM user_sessions s
		   JOIN users u ON u.id = s.user_id
		  WHERE s.token_hash = ?
		  LIMIT 1`,
	)
		.bind(tokenHash)
		.first<UserSessionRow>();
}

export async function touchUserSession(sessionId: number, seenAt: string): Promise<void> {
	await env.DB.prepare("UPDATE user_sessions SET last_seen_at = ? WHERE id = ?")
		.bind(seenAt, sessionId)
		.run();
}

export async function deleteUserSession(sessionId: number): Promise<void> {
	await env.DB.prepare("DELETE FROM user_sessions WHERE id = ?").bind(sessionId).run();
}

export async function deleteExpiredUserSessions(nowIso: string): Promise<void> {
	await env.DB.prepare("DELETE FROM user_sessions WHERE expires_at <= ?").bind(nowIso).run();
}

export async function listUsers(limit: number, offset: number): Promise<PublicUser[]> {
	const result = await env.DB.prepare(
		"SELECT id, name, email, created_at, email_verified FROM users ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
	)
		.bind(limit, offset)
		.all<UserPublicColumns>();
	return (result.results ?? []).map(toPublicUser);
}

export async function userCount(): Promise<number> {
	const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<{
		count: number;
	}>();
	return row?.count ?? 0;
}

// ---------- Reviews ----------

export type PublicReview = {
	id: number;
	rating: number;
	comment: string;
	createdAt: string;
	updatedAt: string;
	userName: string;
};

export type ReviewSummary = {
	average: number;
	count: number;
	stars: Record<string, number>;
};

type ReviewJoinRow = {
	id: number;
	rating: number;
	comment: string;
	created_at: string;
	updated_at: string;
	user_name: string;
};

export async function listReviews(
	slug: string,
	limit: number,
	offset: number,
): Promise<{ reviews: PublicReview[]; summary: ReviewSummary }> {
	const result = await env.DB.prepare(
		`SELECT r.id AS id, r.rating AS rating, r.comment AS comment,
		        r.created_at AS created_at, r.updated_at AS updated_at, u.name AS user_name
		   FROM reviews r
		   JOIN users u ON u.id = r.user_id
		  WHERE r.app_slug = ?
		  ORDER BY r.updated_at DESC, r.id DESC
		  LIMIT ? OFFSET ?`,
	)
		.bind(slug, limit, offset)
		.all<ReviewJoinRow>();
	const reviews = (result.results ?? []).map((row) => ({
		id: row.id,
		rating: row.rating,
		comment: row.comment,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		userName: row.user_name,
	}));

	const stars: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
	const dist = await env.DB.prepare(
		"SELECT rating, COUNT(*) AS count FROM reviews WHERE app_slug = ? GROUP BY rating",
	)
		.bind(slug)
		.all<{ rating: number; count: number }>();
	for (const row of dist.results ?? []) stars[String(row.rating)] = row.count;

	const agg = await env.DB.prepare(
		"SELECT COUNT(*) AS count, COALESCE(AVG(rating), 0) AS average FROM reviews WHERE app_slug = ?",
	)
		.bind(slug)
		.first<{ count: number; average: number }>();
	const count = agg?.count ?? 0;
	const average = count > 0 ? Math.round((agg?.average ?? 0) * 10) / 10 : 0;

	return { reviews, summary: { average, count, stars } };
}

export async function findUserReview(slug: string, userId: number): Promise<PublicReview | null> {
	const row = await env.DB.prepare(
		`SELECT r.id AS id, r.rating AS rating, r.comment AS comment,
		        r.created_at AS created_at, r.updated_at AS updated_at, u.name AS user_name
		   FROM reviews r
		   JOIN users u ON u.id = r.user_id
		  WHERE r.app_slug = ? AND r.user_id = ?
		  LIMIT 1`,
	)
		.bind(slug, userId)
		.first<ReviewJoinRow>();
	if (!row) return null;
	return {
		id: row.id,
		rating: row.rating,
		comment: row.comment,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		userName: row.user_name,
	};
}

export async function upsertReview(input: {
	slug: string;
	userId: number;
	rating: number;
	comment: string;
	nowIso: string;
}): Promise<{ created: boolean }> {
	const existing = await env.DB.prepare(
		"SELECT id FROM reviews WHERE app_slug = ? AND user_id = ? LIMIT 1",
	)
		.bind(input.slug, input.userId)
		.first<{ id: number }>();
	if (existing) {
		await env.DB.prepare("UPDATE reviews SET rating = ?, comment = ?, updated_at = ? WHERE id = ?")
			.bind(input.rating, input.comment, input.nowIso, existing.id)
			.run();
		return { created: false };
	}
	await env.DB.prepare(
		`INSERT INTO reviews (app_slug, user_id, rating, comment, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?)`,
	)
		.bind(input.slug, input.userId, input.rating, input.comment, input.nowIso, input.nowIso)
		.run();
	return { created: true };
}

export async function deleteUserReview(slug: string, userId: number): Promise<boolean> {
	const result = await env.DB.prepare("DELETE FROM reviews WHERE app_slug = ? AND user_id = ?")
		.bind(slug, userId)
		.run();
	return (result.meta.changes ?? 0) > 0;
}

export async function reviewCount(): Promise<number> {
	const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM reviews").first<{
		count: number;
	}>();
	return row?.count ?? 0;
}

export type AdminReviewRow = {
	id: number;
	app_slug: string;
	rating: number;
	comment: string;
	created_at: string;
	updated_at: string;
	user_name: string;
	user_email: string;
};

export async function listAllReviews(limit: number, offset: number): Promise<AdminReviewRow[]> {
	const result = await env.DB.prepare(
		`SELECT r.id AS id, r.app_slug AS app_slug, r.rating AS rating, r.comment AS comment,
		        r.created_at AS created_at, r.updated_at AS updated_at,
		        u.name AS user_name, u.email AS user_email
		   FROM reviews r
		   JOIN users u ON u.id = r.user_id
		  ORDER BY r.created_at DESC, r.id DESC
		  LIMIT ? OFFSET ?`,
	)
		.bind(limit, offset)
		.all<AdminReviewRow>();
	return result.results ?? [];
}

export async function deleteReviewById(id: number): Promise<boolean> {
	const result = await env.DB.prepare("DELETE FROM reviews WHERE id = ?").bind(id).run();
	return (result.meta.changes ?? 0) > 0;
}

// ---------- Email tokens (password reset / email verification) ----------

export type EmailTokenRow = {
	id: number;
	user_id: number;
	purpose: string;
	expires_at: string;
	used_at: string | null;
};

export async function createEmailToken(
	userId: number,
	tokenHash: string,
	purpose: string,
	expiresAt: string,
	createdAt: string,
): Promise<void> {
	await env.DB.batch([
		env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ? AND purpose = ?").bind(
			userId,
			purpose,
		),
		env.DB.prepare(
			`INSERT INTO email_tokens (user_id, token_hash, purpose, expires_at, created_at)
			 VALUES (?, ?, ?, ?, ?)`,
		).bind(userId, tokenHash, purpose, expiresAt, createdAt),
	]);
}

export async function findEmailToken(
	tokenHash: string,
	purpose: string,
): Promise<EmailTokenRow | null> {
	return await env.DB.prepare(
		`SELECT id, user_id, purpose, expires_at, used_at
		   FROM email_tokens
		  WHERE token_hash = ? AND purpose = ?
		  LIMIT 1`,
	)
		.bind(tokenHash, purpose)
		.first<EmailTokenRow>();
}

export async function consumeEmailToken(id: number, usedAt: string): Promise<void> {
	await env.DB.prepare("UPDATE email_tokens SET used_at = ? WHERE id = ?").bind(usedAt, id).run();
}

// ---------- OAuth states ----------

export async function createOauthState(
	stateHash: string,
	returnTo: string,
	expiresAt: string,
): Promise<void> {
	await env.DB.batch([
		env.DB.prepare("DELETE FROM oauth_states WHERE expires_at <= ?").bind(new Date().toISOString()),
		env.DB.prepare(
			"INSERT INTO oauth_states (state_hash, return_to, expires_at) VALUES (?, ?, ?)",
		).bind(stateHash, returnTo, expiresAt),
	]);
}

export async function consumeOauthState(stateHash: string): Promise<{ return_to: string } | null> {
	const row = await env.DB.prepare(
		"SELECT return_to, expires_at FROM oauth_states WHERE state_hash = ? LIMIT 1",
	)
		.bind(stateHash)
		.first<{ return_to: string; expires_at: string }>();
	if (!row) return null;
	await env.DB.prepare("DELETE FROM oauth_states WHERE state_hash = ?").bind(stateHash).run();
	if (Date.parse(row.expires_at) <= Date.now()) return null;
	return { return_to: row.return_to };
}

// ---------- Newsletter subscribers ----------

export async function addSubscriber(
	email: string,
	source: string,
	createdAt: string,
): Promise<boolean> {
	const result = await env.DB.prepare(
		"INSERT OR IGNORE INTO subscribers (email, source, created_at) VALUES (?, ?, ?)",
	)
		.bind(email, source, createdAt)
		.run();
	return (result.meta.changes ?? 0) > 0;
}

export async function listSubscribers(
	limit: number,
	offset: number,
): Promise<{ email: string; source: string; createdAt: string }[]> {
	const result = await env.DB.prepare(
		"SELECT email, source, created_at FROM subscribers ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
	)
		.bind(limit, offset)
		.all<{ email: string; source: string; created_at: string }>();
	return (result.results ?? []).map((row) => ({
		email: row.email,
		source: row.source,
		createdAt: row.created_at,
	}));
}

export async function subscriberCount(): Promise<number> {
	const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM subscribers").first<{
		count: number;
	}>();
	return row?.count ?? 0;
}

// ---------- Daily downloads & page views ----------

export async function incrementDownloadDaily(slug: string, day: string): Promise<void> {
	await env.DB.prepare(
		`INSERT INTO download_daily (slug, day, count) VALUES (?, ?, 1)
		 ON CONFLICT(slug, day) DO UPDATE SET count = count + 1`,
	)
		.bind(slug, day)
		.run();
}

export async function downloadsSince(sinceDay: string): Promise<Record<string, number>> {
	const result = await env.DB.prepare(
		"SELECT slug, SUM(count) AS downloads FROM download_daily WHERE day >= ? GROUP BY slug",
	)
		.bind(sinceDay)
		.all<{ slug: string; downloads: number }>();
	const map: Record<string, number> = {};
	for (const row of result.results ?? []) map[row.slug] = row.downloads;
	return map;
}

export async function recordPageView(day: string, path: string): Promise<void> {
	await env.DB.prepare(
		`INSERT INTO page_views (day, path, count) VALUES (?, ?, 1)
		 ON CONFLICT(day, path) DO UPDATE SET count = count + 1`,
	)
		.bind(day, path)
		.run();
}

export async function pageViewsByDay(sinceDay: string): Promise<{ day: string; count: number }[]> {
	const result = await env.DB.prepare(
		"SELECT day, SUM(count) AS count FROM page_views WHERE day >= ? GROUP BY day ORDER BY day",
	)
		.bind(sinceDay)
		.all<{ day: string; count: number }>();
	return result.results ?? [];
}

export async function recordVisitor(day: string, visitorHash: string): Promise<void> {
	await env.DB.prepare("INSERT OR IGNORE INTO visitors (day, visitor_hash) VALUES (?, ?)")
		.bind(day, visitorHash)
		.run();
}

export async function visitorCount(day: string): Promise<number> {
	const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM visitors WHERE day = ?")
		.bind(day)
		.first<{ count: number }>();
	return row?.count ?? 0;
}

export async function incrementVisitSource(day: string, source: string): Promise<void> {
	await env.DB.prepare(
		`INSERT INTO visit_sources (day, source, count) VALUES (?, ?, 1)
		 ON CONFLICT(day, source) DO UPDATE SET count = count + 1`,
	)
		.bind(day, source)
		.run();
}

export async function visitSourcesSince(
	sinceDay: string,
): Promise<{ source: string; count: number }[]> {
	const result = await env.DB.prepare(
		"SELECT source, SUM(count) AS count FROM visit_sources WHERE day >= ? GROUP BY source ORDER BY count DESC",
	)
		.bind(sinceDay)
		.all<{ source: string; count: number }>();
	return result.results ?? [];
}

export async function subscriberEmails(): Promise<string[]> {
	const result = await env.DB.prepare("SELECT email FROM subscribers ORDER BY id").all<{
		email: string;
	}>();
	return (result.results ?? []).map((row) => row.email);
}

/** Full JSON export of the important tables (used by GET /v1/admin/backup). */
export async function exportDatabase(): Promise<Record<string, unknown[]>> {
	const tables: Record<string, string> = {
		users:
			"SELECT id, email, name, password_hash, created_at, email_verified, github_id FROM users ORDER BY id",
		messages: "SELECT * FROM messages ORDER BY id",
		app_stats: "SELECT * FROM app_stats ORDER BY slug",
		download_daily: "SELECT * FROM download_daily ORDER BY slug, day",
		reviews: "SELECT * FROM reviews ORDER BY id",
		subscribers: "SELECT * FROM subscribers ORDER BY id",
		page_views: "SELECT * FROM page_views ORDER BY day, path",
		visit_sources: "SELECT * FROM visit_sources ORDER BY day, source",
	};
	const out: Record<string, unknown[]> = {};
	for (const [name, sql] of Object.entries(tables)) {
		const result = await env.DB.prepare(sql).all();
		out[name] = result.results ?? [];
	}
	return out;
}
