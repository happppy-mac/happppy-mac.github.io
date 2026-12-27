import { env } from "cloudflare:workers";
import {
	ApiError,
	asInt,
	asMultilineString,
	asString,
	clientIp,
	fail,
	json,
	readJson,
	withHeaders,
} from "./http.ts";
import { requireAdmin, sha256Hex } from "./auth.ts";
import {
	allowedAppSlugs,
	contactRateLimit,
	consumeRateLimit,
	countMessagesSince,
	deleteMessage,
	downloadRateLimit,
	ensureDevSchema,
	getDownload,
	incrementDownload,
	insertMessage,
	listDownloads,
	listMessages,
	markMessageRead,
	messageCounts,
} from "./db.ts";

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const LOCAL_ORIGIN_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export default {
	async fetch(request: Request): Promise<Response> {
		const origin = request.headers.get("origin");
		const cors: Record<string, string> =
			origin && isOriginAllowed(origin)
				? {
						"access-control-allow-origin": origin,
						"access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
						"access-control-allow-headers": "content-type, x-admin-token",
						"access-control-max-age": "86400",
						vary: "Origin",
					}
				: {};

		try {
			if (env.LOCAL_DEV === "true") {
				await ensureDevSchema();
			}

			const url = new URL(request.url);
			const path = url.pathname.replace(/\/+$/, "") || "/";
			const method = request.method.toUpperCase();

			if (method === "OPTIONS") {
				return new Response(null, { status: 204, headers: cors });
			}
			if (origin && !isOriginAllowed(origin) && method !== "GET" && method !== "HEAD") {
				throw new ApiError(403, "origin_not_allowed", "This origin is not allowed to call the API");
			}

			return withHeaders(await route(request, method, path), cors);
		} catch (error) {
			const response =
				error instanceof ApiError
					? fail(error.status, error.code, error.message)
					: (console.error(
							JSON.stringify({
								message: "unhandled error",
								error: error instanceof Error ? error.message : String(error),
							}),
						),
						fail(500, "internal_error", "Internal server error"));
			return withHeaders(response, cors);
		}
	},
} satisfies ExportedHandler;

async function route(request: Request, method: string, path: string): Promise<Response> {
	if (method === "GET" && path === "/v1/health") {
		return json({ ok: true, service: "mqa-api", time: new Date().toISOString() });
	}

	// Public: contact form + download stats
	if (method === "POST" && path === "/v1/contact") {
		return await submitContact(request);
	}
	if (method === "GET" && path === "/v1/apps/stats") {
		return json({ apps: await knownDownloadStats() });
	}
	const downloadMatch = path.match(/^\/v1\/apps\/([^/]+)\/download$/);
	if (method === "POST" && downloadMatch) {
		return await recordDownload(request, decodeURIComponent(downloadMatch[1]));
	}
	const statsMatch = path.match(/^\/v1\/apps\/([^/]+)\/stats$/);
	if (method === "GET" && statsMatch) {
		const slug = parseSlug(decodeURIComponent(statsMatch[1]));
		if (!isKnownApp(slug)) {
			throw new ApiError(404, "app_not_found", "App not found");
		}
		return json({ slug, downloads: await getDownload(slug) });
	}

	// Admin
	if (method === "GET" && path === "/v1/admin/overview") {
		await requireAdmin(request);
		return json({ messages: await messageCounts(), apps: await knownDownloadStats() });
	}
	if (method === "GET" && path === "/v1/admin/messages") {
		await requireAdmin(request);
		return await adminListMessages(request);
	}
	const readMatch = path.match(/^\/v1\/admin\/messages\/(\d+)\/read$/);
	if (method === "POST" && readMatch) {
		await requireAdmin(request);
		return await adminMarkRead(Number(readMatch[1]));
	}
	const messageMatch = path.match(/^\/v1\/admin\/messages\/(\d+)$/);
	if (method === "DELETE" && messageMatch) {
		await requireAdmin(request);
		return await adminDeleteMessage(Number(messageMatch[1]));
	}

	throw new ApiError(404, "not_found", "Endpoint not found");
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOriginAllowed(origin: string): boolean {
	const allowed = (env.ALLOWED_ORIGINS ?? "")
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
	if (allowed.includes(origin)) return true;
	return env.LOCAL_DEV === "true" && LOCAL_ORIGIN_PATTERN.test(origin);
}

function parseSlug(raw: string): string {
	const slug = raw.trim().toLowerCase();
	if (!SLUG_PATTERN.test(slug)) {
		throw new ApiError(400, "invalid_slug", "App slug is invalid");
	}
	return slug;
}

function isKnownApp(slug: string): boolean {
	return allowedAppSlugs().includes(slug);
}

/** Download stats only for real apps listed in ALLOWED_APP_SLUGS (mirrors content/apps.json). */
async function knownDownloadStats() {
	const allowed = new Set(allowedAppSlugs());
	const rows = await listDownloads();
	return rows.filter((row) => allowed.has(row.slug));
}

async function submitContact(request: Request): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};

	// Honeypot: bots fill every input. Pretend it worked and throw the message away.
	if (asString(fields.website, 200)) {
		return json({ ok: true });
	}

	const name = asString(fields.name, 80);
	const email = asString(fields.email, 160).toLowerCase();
	const subject = asString(fields.subject, 120);
	const message = asMultilineString(fields.message, 5000);

	if (!name) {
		throw new ApiError(400, "name_required", "Please enter your name");
	}
	if (!EMAIL_PATTERN.test(email)) {
		throw new ApiError(400, "email_invalid", "Please enter a valid email address");
	}
	if (message.length < 5) {
		throw new ApiError(400, "message_too_short", "Your message is too short");
	}

	// Only store a hash of the IP address, enough for rate limiting without keeping it.
	const ipHash = await sha256Hex(`mqa-contact:${clientIp(request)}`);
	const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
	if ((await countMessagesSince(ipHash, since)) >= contactRateLimit()) {
		throw new ApiError(429, "rate_limited", "Too many messages. Please try again later.");
	}

	const id = await insertMessage({
		name,
		email,
		subject,
		message,
		ipHash,
		createdAt: new Date().toISOString(),
	});
	return json({ ok: true, id }, { status: 201 });
}

async function recordDownload(request: Request, rawSlug: string): Promise<Response> {
	const slug = parseSlug(rawSlug);
	if (!isKnownApp(slug)) {
		throw new ApiError(404, "app_not_found", "App not found");
	}

	// Count at most downloadRateLimit() downloads per IP per hour.
	const ipHash = await sha256Hex(`mqa-download:${clientIp(request)}`);
	const quota = await consumeRateLimit("download", ipHash, downloadRateLimit(), 60 * 60 * 1000);
	if (!quota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many download requests. Please try again later.");
	}

	const downloads = await incrementDownload(slug);
	return json({ slug, downloads });
}

async function adminListMessages(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const statusParam = url.searchParams.get("status");
	const status = statusParam === "new" || statusParam === "read" ? statusParam : "all";
	const limit = asInt(url.searchParams.get("limit"), 1, 100, 50);
	const offset = asInt(url.searchParams.get("offset"), 0, 100000, 0);

	const messages = await listMessages({ status, limit, offset });
	const counts = await messageCounts();
	return json({ messages, total: counts.total, unread: counts.unread, limit, offset });
}

async function adminMarkRead(id: number): Promise<Response> {
	if (!(await markMessageRead(id))) {
		throw new ApiError(404, "message_not_found", "Message not found");
	}
	return json({ ok: true, id });
}

async function adminDeleteMessage(id: number): Promise<Response> {
	if (!(await deleteMessage(id))) {
		throw new ApiError(404, "message_not_found", "Message not found");
	}
	return json({ ok: true, id });
}
