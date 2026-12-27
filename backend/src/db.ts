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

export function contactRateLimit(): number {
	const parsed = Number.parseInt(env.CONTACT_RATE_LIMIT_PER_HOUR ?? "5", 10);
	if (!Number.isFinite(parsed)) return 5;
	return Math.min(100, Math.max(1, parsed));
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
