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
