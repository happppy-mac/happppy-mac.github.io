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
		.filter(Boolean)
		.map((statement) => env.DB.prepare(statement));
	await env.DB.batch(statements);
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
};

export type PublicUser = {
	id: number;
	name: string;
	email: string;
	createdAt: string;
};

export function toPublicUser(
	row: Pick<UserRow, "id" | "name" | "email" | "created_at">,
): PublicUser {
	return { id: row.id, name: row.name, email: row.email, createdAt: row.created_at };
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
	return await env.DB.prepare(
		"SELECT id, email, name, password_hash, created_at FROM users WHERE email = ? LIMIT 1",
	)
		.bind(email)
		.first<UserRow>();
}

export async function findUserById(id: number): Promise<UserRow | null> {
	return await env.DB.prepare(
		"SELECT id, email, name, password_hash, created_at FROM users WHERE id = ? LIMIT 1",
	)
		.bind(id)
		.first<UserRow>();
}

export async function updateUserName(id: number, name: string): Promise<PublicUser | null> {
	await env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, id).run();
	const row = await env.DB.prepare("SELECT id, name, email, created_at FROM users WHERE id = ?")
		.bind(id)
		.first<Pick<UserRow, "id" | "name" | "email" | "created_at">>();
	return row ? toPublicUser(row) : null;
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
};

export async function findUserSession(tokenHash: string): Promise<UserSessionRow | null> {
	return await env.DB.prepare(
		`SELECT s.id AS session_id,
		        s.expires_at AS expires_at,
		        u.id AS id,
		        u.email AS email,
		        u.name AS name,
		        u.created_at AS created_at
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
		"SELECT id, name, email, created_at FROM users ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
	)
		.bind(limit, offset)
		.all<Pick<UserRow, "id" | "name" | "email" | "created_at">>();
	return (result.results ?? []).map(toPublicUser);
}

export async function userCount(): Promise<number> {
	const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM users").first<{
		count: number;
	}>();
	return row?.count ?? 0;
}
