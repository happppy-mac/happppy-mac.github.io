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
import { randomToken, requireAdmin, requireUser, sha256Hex } from "./auth.ts";
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from "./passwords.ts";
import {
	addSubscriber,
	allowedAppSlugs,
	consumeEmailToken,
	consumeOauthState,
	consumeRateLimit,
	contactRateLimit,
	countMessagesSince,
	createEmailToken,
	createGithubUser,
	createOauthState,
	createUser,
	createUserSession,
	deleteAllUserSessions,
	deleteExpiredUserSessions,
	deleteMessage,
	deleteOtherUserSessions,
	deleteReviewById,
	deleteUserAccount,
	deleteUserReview,
	deleteUserSession,
	downloadRateLimit,
	downloadsSince,
	ensureDevSchema,
	findEmailToken,
	findUserByEmail,
	findUserByGithubId,
	findUserById,
	findUserReview,
	getDownload,
	getRateCount,
	incrementDownload,
	incrementDownloadDaily,
	insertMessage,
	linkGithubUser,
	listAllReviews,
	listDownloads,
	listMessages,
	listReviews,
	listSubscribers,
	listUsers,
	loginFailLimit,
	loginFailWindowMs,
	markMessageRead,
	messageCounts,
	pageViewsByDay,
	exportDatabase,
	incrementVisitSource,
	recordPageView,
	recordVisitor,
	registerRateLimit,
	reviewCount,
	setEmailVerified,
	subscriberCount,
	subscriberEmails,
	toPublicUser,
	updateUserName,
	updateUserPassword,
	upsertReview,
	userCount,
	visitSourcesSince,
	visitorCount,
} from "./db.ts";
import {
	emailConfigured,
	isPlaceholderSecret,
	notifyOwner,
	sendBroadcast,
	sendEmail,
} from "./mail.ts";

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const LOCAL_ORIGIN_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export default {
	async fetch(request: Request, _env: Env, ctx: ExecutionContext): Promise<Response> {
		const origin = request.headers.get("origin");
		const cors: Record<string, string> =
			origin && isOriginAllowed(origin)
				? {
						"access-control-allow-origin": origin,
						"access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
						"access-control-allow-headers": "content-type, authorization, x-admin-token",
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

			return withHeaders(await route(request, method, path, ctx), cors);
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
};

async function route(
	request: Request,
	method: string,
	path: string,
	ctx: ExecutionContext,
): Promise<Response> {
	if (method === "GET" && path === "/v1/health") {
		return json({ ok: true, service: "mqa-api", time: new Date().toISOString() });
	}

	// Public: contact form + download stats + site stats
	if (method === "POST" && path === "/v1/contact") {
		return await submitContact(request, ctx);
	}
	if (method === "GET" && path === "/v1/stats") {
		return await publicStats();
	}
	if (method === "POST" && path === "/v1/analytics/view") {
		return await recordView(request);
	}
	if (method === "POST" && path === "/v1/subscribe") {
		return await subscribe(request, ctx);
	}
	if (method === "GET" && path === "/v1/apps/stats") {
		return await publicDownloadStats(request);
	}

	// Reviews
	const reviewsMatch = path.match(/^\/v1\/apps\/([^/]+)\/reviews$/);
	if (reviewsMatch) {
		const slug = parseSlug(decodeURIComponent(reviewsMatch[1]));
		if (!isKnownApp(slug)) {
			throw new ApiError(404, "app_not_found", "App not found");
		}
		if (method === "GET") {
			return await publicReviews(slug, request);
		}
		if (method === "POST") {
			return await submitReview(request, slug, ctx);
		}
	}
	const myReviewMatch = path.match(/^\/v1\/apps\/([^/]+)\/reviews\/me$/);
	if (method === "DELETE" && myReviewMatch) {
		const slug = parseSlug(decodeURIComponent(myReviewMatch[1]));
		if (!isKnownApp(slug)) {
			throw new ApiError(404, "app_not_found", "App not found");
		}
		const auth = await requireUser(request);
		const removed = await deleteUserReview(slug, auth.user.id);
		return json({ ok: true, removed });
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

	// Accounts
	if (method === "POST" && path === "/v1/auth/register") {
		return await registerUser(request, ctx);
	}
	if (method === "POST" && path === "/v1/auth/forgot") {
		return await forgotPassword(request);
	}
	if (method === "POST" && path === "/v1/auth/reset-password") {
		return await resetPassword(request);
	}
	if (method === "POST" && path === "/v1/auth/verify-email/send") {
		return await sendVerificationEmail(request);
	}
	if (method === "POST" && path === "/v1/auth/verify-email") {
		return await verifyEmail(request);
	}
	if (method === "GET" && path === "/v1/auth/providers") {
		return json({ github: githubConfigured() });
	}
	if (method === "GET" && path === "/v1/auth/github/start") {
		return await githubStart(request);
	}
	if (method === "GET" && path === "/v1/auth/github/callback") {
		return await githubCallback(request);
	}
	if (method === "POST" && path === "/v1/auth/login") {
		return await loginUser(request);
	}
	if (method === "POST" && path === "/v1/auth/logout") {
		const auth = await requireUser(request);
		await deleteUserSession(auth.sessionId);
		return json({ ok: true });
	}
	if (method === "POST" && path === "/v1/auth/logout-others") {
		const auth = await requireUser(request);
		// Keep the current session, sign out every other device.
		await deleteOtherUserSessions(auth.user.id, auth.sessionId);
		return json({ ok: true });
	}
	if (method === "GET" && path === "/v1/auth/me") {
		const auth = await requireUser(request);
		return json({ user: auth.user });
	}
	if (method === "PATCH" && path === "/v1/auth/me") {
		return await updateDisplayName(request);
	}
	if (method === "DELETE" && path === "/v1/auth/me") {
		return await deleteAccount(request);
	}
	if (method === "POST" && path === "/v1/auth/change-password") {
		return await changePassword(request);
	}

	// Admin
	if (method === "GET" && path === "/v1/admin/overview") {
		await requireAdmin(request);
		return json({
			messages: await messageCounts(),
			users: { total: await userCount() },
			reviews: { total: await reviewCount() },
			subscribers: { total: await subscriberCount() },
			views: await viewOverview(),
			apps: await knownDownloadStats(),
		});
	}
	if (method === "GET" && path === "/v1/admin/reviews") {
		await requireAdmin(request);
		const url = new URL(request.url);
		const limit = asInt(url.searchParams.get("limit"), 1, 100, 50);
		const offset = asInt(url.searchParams.get("offset"), 0, 100000, 0);
		return json({
			reviews: await listAllReviews(limit, offset),
			total: await reviewCount(),
			limit,
			offset,
		});
	}
	const adminReviewMatch = path.match(/^\/v1\/admin\/reviews\/(\d+)$/);
	if (method === "DELETE" && adminReviewMatch) {
		await requireAdmin(request);
		if (!(await deleteReviewById(Number(adminReviewMatch[1])))) {
			throw new ApiError(404, "review_not_found", "Review not found");
		}
		return json({ ok: true });
	}
	if (method === "GET" && path === "/v1/admin/backup") {
		await requireAdmin(request);
		return json({
			exportedAt: new Date().toISOString(),
			database: "mqa-api-db",
			tables: await exportDatabase(),
		});
	}
	if (method === "POST" && path === "/v1/admin/broadcast") {
		await requireAdmin(request);
		return await adminBroadcast(request);
	}
	if (method === "GET" && path === "/v1/admin/subscribers") {
		await requireAdmin(request);
		const url = new URL(request.url);
		const limit = asInt(url.searchParams.get("limit"), 1, 100, 50);
		const offset = asInt(url.searchParams.get("offset"), 0, 100000, 0);
		return json({
			subscribers: await listSubscribers(limit, offset),
			total: await subscriberCount(),
			limit,
			offset,
		});
	}
	if (method === "GET" && path === "/v1/admin/users") {
		await requireAdmin(request);
		return await adminListUsers(request);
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

async function submitContact(request: Request, ctx: ExecutionContext): Promise<Response> {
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
	ctx.waitUntil(
		notifyOwner(
			`New message from ${name}`,
			`Name: ${name}\nEmail: ${email}\nSubject: ${subject || "(none)"}\n\n${message}\n\nRead and reply: https://happppy-mac.github.io/admin.html`,
		),
	);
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
	await incrementDownloadDaily(slug, new Date().toISOString().slice(0, 10));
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

async function adminListUsers(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const limit = asInt(url.searchParams.get("limit"), 1, 100, 50);
	const offset = asInt(url.searchParams.get("offset"), 0, 100000, 0);
	const users = await listUsers(limit, offset);
	return json({ users, total: await userCount(), limit, offset });
}

// ---------- Accounts ----------

const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

async function issueUserSession(userId: number): Promise<{ token: string; expiresAt: string }> {
	const token = randomToken();
	const now = new Date();
	const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_MS).toISOString();
	await createUserSession(userId, await sha256Hex(token), now.toISOString(), expiresAt);
	// Opportunistic cleanup so expired sessions do not pile up.
	await deleteExpiredUserSessions(now.toISOString());
	return { token, expiresAt };
}

async function registerUser(request: Request, ctx: ExecutionContext): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};

	const name = asString(fields.name, 60);
	const email = asString(fields.email, 160).toLowerCase();
	const password = typeof fields.password === "string" ? fields.password : "";

	if (!name) {
		throw new ApiError(400, "name_required", "Please enter your name");
	}
	if (!EMAIL_PATTERN.test(email)) {
		throw new ApiError(400, "email_invalid", "Please enter a valid email address");
	}
	if (password.length < 8) {
		throw new ApiError(400, "password_too_short", "Password must be at least 8 characters");
	}
	if (password.length > 128) {
		throw new ApiError(400, "password_too_long", "Password is too long");
	}

	const ipHash = await sha256Hex(`mqa-register:${clientIp(request)}`);
	const quota = await consumeRateLimit("register", ipHash, registerRateLimit(), 60 * 60 * 1000);
	if (!quota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many sign-up attempts. Please try again later.");
	}

	if (await findUserByEmail(email)) {
		throw new ApiError(409, "email_taken", "An account with this email already exists");
	}

	const passwordHash = await hashPassword(password);
	let user;
	try {
		user = await createUser({
			name,
			email,
			passwordHash,
			createdAt: new Date().toISOString(),
		});
	} catch {
		// Unique constraint: another request registered the same email at the same time.
		throw new ApiError(409, "email_taken", "An account with this email already exists");
	}

	const session = await issueUserSession(user.id);
	if (emailConfigured()) {
		ctx.waitUntil(sendVerificationLink(user.id, user.name, user.email, siteUrlFor(request)));
	}
	return json(
		{ user: toPublicUser(user), token: session.token, expiresAt: session.expiresAt },
		{ status: 201 },
	);
}

async function loginUser(request: Request): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};

	const email = asString(fields.email, 160).toLowerCase();
	const password = typeof fields.password === "string" ? fields.password : "";
	if (!email || !password) {
		throw new ApiError(400, "credentials_required", "Please enter your email and password");
	}

	const ipHash = await sha256Hex(`mqa-login:${clientIp(request)}`);
	const limit = loginFailLimit();
	const windowMs = loginFailWindowMs();
	if ((await getRateCount("login-fail", ipHash, windowMs)) >= limit) {
		throw new ApiError(
			429,
			"too_many_attempts",
			"Too many failed sign-in attempts. Please try again later.",
		);
	}

	const user = await findUserByEmail(email);
	// Always run the password hash, even for unknown emails, so timing does not leak accounts.
	const valid = await verifyPassword(password, user ? user.password_hash : DUMMY_PASSWORD_HASH);
	if (!user || !valid) {
		await consumeRateLimit("login-fail", ipHash, limit, windowMs);
		throw new ApiError(401, "invalid_credentials", "Email or password is incorrect");
	}

	const session = await issueUserSession(user.id);
	return json({ user: toPublicUser(user), token: session.token, expiresAt: session.expiresAt });
}

/** Shared throttle for endpoints that ask a signed-in user to re-enter their password. */
async function checkPasswordThrottle(
	request: Request,
): Promise<{ ipHash: string; limit: number; windowMs: number }> {
	const ipHash = await sha256Hex(`mqa-password:${clientIp(request)}`);
	const limit = loginFailLimit();
	const windowMs = loginFailWindowMs();
	if ((await getRateCount("password-fail", ipHash, windowMs)) >= limit) {
		throw new ApiError(
			429,
			"too_many_attempts",
			"Too many failed attempts. Please try again later.",
		);
	}
	return { ipHash, limit, windowMs };
}

async function verifySignedInUsersPassword(
	userId: number,
	password: string,
	throttle: { ipHash: string; limit: number; windowMs: number },
): Promise<boolean> {
	const row = await findUserById(userId);
	const valid = await verifyPassword(password, row ? row.password_hash : DUMMY_PASSWORD_HASH);
	if (!row || !valid) {
		await consumeRateLimit("password-fail", throttle.ipHash, throttle.limit, throttle.windowMs);
		return false;
	}
	return true;
}

async function updateDisplayName(request: Request): Promise<Response> {
	const auth = await requireUser(request);
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const name = asString(fields.name, 60);
	if (!name) {
		throw new ApiError(400, "name_required", "Please enter your name");
	}
	const user = await updateUserName(auth.user.id, name);
	if (!user) {
		throw new ApiError(404, "user_not_found", "Account not found");
	}
	return json({ user });
}

async function changePassword(request: Request): Promise<Response> {
	const auth = await requireUser(request);
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const currentPassword = typeof fields.currentPassword === "string" ? fields.currentPassword : "";
	const newPassword = typeof fields.newPassword === "string" ? fields.newPassword : "";

	if (!currentPassword) {
		throw new ApiError(400, "credentials_required", "Please enter your current password");
	}
	if (newPassword.length < 8) {
		throw new ApiError(400, "password_too_short", "Password must be at least 8 characters");
	}
	if (newPassword.length > 128) {
		throw new ApiError(400, "password_too_long", "Password is too long");
	}

	const throttle = await checkPasswordThrottle(request);
	if (!(await verifySignedInUsersPassword(auth.user.id, currentPassword, throttle))) {
		throw new ApiError(401, "invalid_credentials", "Current password is incorrect");
	}

	await updateUserPassword(auth.user.id, await hashPassword(newPassword));
	// Sign out everywhere else; keep the session that made the change.
	await deleteOtherUserSessions(auth.user.id, auth.sessionId);
	return json({ ok: true });
}

async function deleteAccount(request: Request): Promise<Response> {
	const auth = await requireUser(request);
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const password = typeof fields.password === "string" ? fields.password : "";
	if (!password) {
		throw new ApiError(400, "credentials_required", "Please enter your password");
	}

	const throttle = await checkPasswordThrottle(request);
	if (!(await verifySignedInUsersPassword(auth.user.id, password, throttle))) {
		throw new ApiError(401, "invalid_credentials", "Password is incorrect");
	}

	await deleteUserAccount(auth.user.id);
	return json({ ok: true });
}

// ---------- Public stats, page views, newsletter ----------

function dayString(date: Date): string {
	return date.toISOString().slice(0, 10);
}

async function publicStats(): Promise<Response> {
	const apps = await knownDownloadStats();
	const downloads = apps.reduce((sum, row) => sum + (Number(row.downloads) || 0), 0);
	return json({
		downloads,
		users: await userCount(),
		apps: allowedAppSlugs().length,
	});
}

async function publicDownloadStats(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const period = url.searchParams.get("period");
	if (period === "week") {
		const since = dayString(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
		const map = await downloadsSince(since);
		const apps = allowedAppSlugs()
			.map((slug) => ({ slug, downloads: map[slug] ?? 0 }))
			.sort((a, b) => b.downloads - a.downloads || a.slug.localeCompare(b.slug));
		return json({ period: "week", apps });
	}
	return json({ period: "all", apps: await knownDownloadStats() });
}

const ALLOWED_VIEW_PATHS = new Set([
	"index",
	"software",
	"app",
	"contact",
	"account",
	"popular",
	"other",
]);

const ALLOWED_SOURCES = new Set(["direct", "search", "social", "github", "other"]);

async function recordView(request: Request): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const raw = asString(fields.path, 32).toLowerCase();
	const path = ALLOWED_VIEW_PATHS.has(raw) ? raw : "other";
	const rawSource = asString(fields.source, 16).toLowerCase();
	const source = ALLOWED_SOURCES.has(rawSource) ? rawSource : "direct";

	const ipHash = await sha256Hex(`mqa-view:${clientIp(request)}`);
	const quota = await consumeRateLimit("view", ipHash, 120, 60 * 60 * 1000);
	if (quota.allowed) {
		const day = dayString(new Date());
		await recordPageView(day, path);
		await incrementVisitSource(day, source);
		// Daily unique visitor: a salted hash of IP + browser + day, never the raw values.
		const userAgent = request.headers.get("user-agent") ?? "";
		const visitorHash = (await sha256Hex(`mqa-uv:${clientIp(request)}:${userAgent}:${day}`)).slice(
			0,
			32,
		);
		await recordVisitor(day, visitorHash);
	}
	return json({ ok: true });
}

async function viewOverview(): Promise<{
	today: number;
	visitorsToday: number;
	week: { day: string; count: number }[];
	sources: { source: string; count: number }[];
}> {
	const now = Date.now();
	const days: string[] = [];
	for (let i = 6; i >= 0; i -= 1) days.push(dayString(new Date(now - i * 24 * 60 * 60 * 1000)));
	const rows = await pageViewsByDay(days[0]);
	const map: Record<string, number> = {};
	for (const row of rows) map[row.day] = row.count;
	const week = days.map((day) => ({ day, count: map[day] ?? 0 }));
	const today = days[days.length - 1];
	return {
		today: map[today] ?? 0,
		visitorsToday: await visitorCount(today),
		week,
		sources: await visitSourcesSince(days[0]),
	};
}

async function adminBroadcast(request: Request): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const subject = asString(fields.subject, 150);
	const message = asMultilineString(fields.message, 5000);
	if (subject.length < 2) {
		throw new ApiError(400, "subject_required", "Please enter a subject");
	}
	if (message.length < 5) {
		throw new ApiError(400, "message_too_short", "Please write the announcement text");
	}
	if (!emailConfigured() && env.LOCAL_DEV !== "true") {
		throw new ApiError(
			503,
			"email_not_configured",
			"Email delivery is not configured yet (RESEND_API_KEY missing)",
		);
	}
	const recipients = await subscriberEmails();
	const result = await sendBroadcast(recipients, subject, message);
	return json({ total: recipients.length, sent: result.sent, failed: result.failed });
}

async function subscribe(request: Request, ctx: ExecutionContext): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const email = asString(fields.email, 160).toLowerCase();
	const source = asString(fields.source, 32) || "website";
	if (!EMAIL_PATTERN.test(email)) {
		throw new ApiError(400, "email_invalid", "Please enter a valid email address");
	}
	const ipHash = await sha256Hex(`mqa-sub:${clientIp(request)}`);
	const quota = await consumeRateLimit("subscribe", ipHash, 5, 60 * 60 * 1000);
	if (!quota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many requests. Please try again later.");
	}
	const inserted = await addSubscriber(email, source, new Date().toISOString());
	if (inserted) {
		ctx.waitUntil(
			notifyOwner("New subscriber", `New newsletter subscriber: ${email} (from ${source})`),
		);
	}
	return json({ ok: true, alreadySubscribed: !inserted });
}

// ---------- Reviews ----------

async function publicReviews(slug: string, request: Request): Promise<Response> {
	const url = new URL(request.url);
	const limit = asInt(url.searchParams.get("limit"), 1, 50, 20);
	const offset = asInt(url.searchParams.get("offset"), 0, 100000, 0);
	const data = await listReviews(slug, limit, offset);

	// Include the signed-in user's own review when a valid token is sent.
	let mine: unknown = null;
	const header = request.headers.get("authorization") ?? "";
	if (header.startsWith("Bearer ")) {
		try {
			const auth = await requireUser(request);
			mine = await findUserReview(slug, auth.user.id);
		} catch {
			// Invalid or expired token: treat as anonymous.
		}
	}
	return json({ summary: data.summary, reviews: data.reviews, mine, limit, offset });
}

async function submitReview(
	request: Request,
	slug: string,
	ctx: ExecutionContext,
): Promise<Response> {
	const auth = await requireUser(request);
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const rating = asInt(fields.rating, 0, 5, 0);
	if (rating < 1) {
		throw new ApiError(400, "rating_invalid", "Please choose a rating from 1 to 5 stars");
	}
	const comment = asMultilineString(fields.comment, 1000);

	const ipHash = await sha256Hex(`mqa-review:${clientIp(request)}`);
	const quota = await consumeRateLimit("review", ipHash, 20, 60 * 60 * 1000);
	if (!quota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many requests. Please try again later.");
	}

	const result = await upsertReview({
		slug,
		userId: auth.user.id,
		rating,
		comment,
		nowIso: new Date().toISOString(),
	});
	if (result.created) {
		ctx.waitUntil(
			notifyOwner(
				`New ${rating}★ review for ${slug}`,
				`From: ${auth.user.name} <${auth.user.email}>\nRating: ${rating}/5\n\n${comment || "(no comment)"}\n\nModerate: https://happppy-mac.github.io/admin.html`,
			),
		);
	}

	const data = await listReviews(slug, 20, 0);
	return json(
		{
			ok: true,
			created: result.created,
			summary: data.summary,
			reviews: data.reviews,
			mine: await findUserReview(slug, auth.user.id),
		},
		{ status: result.created ? 201 : 200 },
	);
}

// ---------- Email verification & password reset ----------

function siteUrl(): string {
	return ((env.SITE_URL ?? "").trim() || "https://happppy-mac.github.io").replace(/\/+$/, "");
}

/** In local dev, email links point back at the page that made the request (e.g. the local frontend). */
function siteUrlFor(request: Request): string {
	if (env.LOCAL_DEV === "true") {
		const origin = request.headers.get("origin") ?? "";
		if (origin && isOriginAllowed(origin)) return origin.replace(/\/+$/, "");
	}
	return siteUrl();
}

async function issueEmailToken(
	userId: number,
	purpose: "reset" | "verify",
	ttlMs: number,
): Promise<string> {
	const token = randomToken(32);
	const now = new Date();
	await createEmailToken(
		userId,
		await sha256Hex(token),
		purpose,
		new Date(now.getTime() + ttlMs).toISOString(),
		now.toISOString(),
	);
	return token;
}

async function sendVerificationLink(
	userId: number,
	name: string,
	email: string,
	baseUrl: string,
): Promise<string> {
	const token = await issueEmailToken(userId, "verify", 24 * 60 * 60 * 1000);
	const link = `${baseUrl}/account.html?verify=${token}`;
	await sendEmail({
		to: email,
		subject: "Verify your MQA MacLite email",
		text: `Hi ${name},\n\nPlease confirm your email address by opening this link (valid for 24 hours):\n${link}\n\nIf you did not create an account, you can ignore this email.`,
	});
	return link;
}

async function forgotPassword(request: Request): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const email = asString(fields.email, 160).toLowerCase();
	if (!EMAIL_PATTERN.test(email)) {
		throw new ApiError(400, "email_invalid", "Please enter a valid email address");
	}

	const ipHash = await sha256Hex(`mqa-forgot:${clientIp(request)}`);
	const quota = await consumeRateLimit("forgot-ip", ipHash, 5, 60 * 60 * 1000);
	if (!quota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many requests. Please try again later.");
	}
	if (!emailConfigured() && env.LOCAL_DEV !== "true") {
		throw new ApiError(
			503,
			"email_not_configured",
			"Email delivery is not configured yet. Please contact the site owner directly.",
		);
	}

	const response: Record<string, unknown> = { ok: true };
	const user = await findUserByEmail(email);
	if (user) {
		const emailHash = await sha256Hex(`mqa-forgot-email:${email}`);
		const emailQuota = await consumeRateLimit("forgot-email", emailHash, 3, 60 * 60 * 1000);
		if (emailQuota.allowed) {
			const token = await issueEmailToken(user.id, "reset", 30 * 60 * 1000);
			const link = `${siteUrlFor(request)}/account.html?reset=${token}`;
			await sendEmail({
				to: email,
				subject: "Reset your MQA MacLite password",
				text: `Hi ${user.name},\n\nUse this link to choose a new password (valid for 30 minutes):\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
			});
			if (env.LOCAL_DEV === "true") response.devLink = link;
		}
	}
	return json(response);
}

async function resetPassword(request: Request): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const token = asString(fields.token, 200);
	const newPassword = typeof fields.newPassword === "string" ? fields.newPassword : "";
	if (!token) {
		throw new ApiError(400, "invalid_token", "This reset link is invalid or has expired");
	}
	if (newPassword.length < 8) {
		throw new ApiError(400, "password_too_short", "Password must be at least 8 characters");
	}
	if (newPassword.length > 128) {
		throw new ApiError(400, "password_too_long", "Password is too long");
	}

	const row = await findEmailToken(await sha256Hex(token), "reset");
	if (
		!row ||
		row.used_at ||
		!Number.isFinite(Date.parse(row.expires_at)) ||
		Date.parse(row.expires_at) <= Date.now()
	) {
		throw new ApiError(
			400,
			"invalid_token",
			"This reset link is invalid or has expired. Please request a new one.",
		);
	}

	await updateUserPassword(row.user_id, await hashPassword(newPassword));
	await consumeEmailToken(row.id, new Date().toISOString());
	// Possession of the mailbox proves ownership, and every existing session is revoked.
	await setEmailVerified(row.user_id);
	await deleteAllUserSessions(row.user_id);
	return json({ ok: true });
}

async function sendVerificationEmail(request: Request): Promise<Response> {
	const auth = await requireUser(request);
	const row = await findUserById(auth.user.id);
	if (row?.email_verified) {
		throw new ApiError(400, "already_verified", "Your email is already verified");
	}
	if (!emailConfigured() && env.LOCAL_DEV !== "true") {
		throw new ApiError(
			503,
			"email_not_configured",
			"Email delivery is not configured yet. Please contact the site owner directly.",
		);
	}
	const ipHash = await sha256Hex(`mqa-verify:${clientIp(request)}`);
	const quota = await consumeRateLimit("verify-ip", ipHash, 5, 60 * 60 * 1000);
	if (!quota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many requests. Please try again later.");
	}
	const link = await sendVerificationLink(
		auth.user.id,
		auth.user.name,
		auth.user.email,
		siteUrlFor(request),
	);
	const payload: Record<string, unknown> = { ok: true };
	if (env.LOCAL_DEV === "true") payload.devLink = link;
	return json(payload);
}

async function verifyEmail(request: Request): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const token = asString(fields.token, 200);
	if (!token) {
		throw new ApiError(400, "invalid_token", "This verification link is invalid or has expired");
	}
	const row = await findEmailToken(await sha256Hex(token), "verify");
	if (
		!row ||
		row.used_at ||
		!Number.isFinite(Date.parse(row.expires_at)) ||
		Date.parse(row.expires_at) <= Date.now()
	) {
		throw new ApiError(400, "invalid_token", "This verification link is invalid or has expired");
	}
	await setEmailVerified(row.user_id);
	await consumeEmailToken(row.id, new Date().toISOString());
	return json({ ok: true, verified: true });
}

// ---------- GitHub OAuth ----------

function githubConfigured(): boolean {
	return !!(env.GITHUB_CLIENT_ID ?? "").trim() && !isPlaceholderSecret(env.GITHUB_CLIENT_SECRET);
}

async function githubStart(request: Request): Promise<Response> {
	if (!githubConfigured()) {
		throw new ApiError(503, "github_not_configured", "GitHub sign-in is not configured yet");
	}
	const url = new URL(request.url);
	const requested = url.searchParams.get("return") ?? "";
	let returnTo = `${siteUrl()}/account.html`;
	try {
		const parsed = new URL(requested);
		if (
			isOriginAllowed(parsed.origin) &&
			(parsed.protocol === "https:" || env.LOCAL_DEV === "true")
		) {
			returnTo = `${parsed.origin}/account.html`;
		}
	} catch {
		// Keep the default return URL.
	}

	const state = randomToken(24);
	await createOauthState(
		await sha256Hex(state),
		returnTo,
		new Date(Date.now() + 10 * 60 * 1000).toISOString(),
	);

	const authorize = new URL("https://github.com/login/oauth/authorize");
	authorize.searchParams.set("client_id", (env.GITHUB_CLIENT_ID ?? "").trim());
	authorize.searchParams.set("redirect_uri", `${url.origin}/v1/auth/github/callback`);
	authorize.searchParams.set("scope", "read:user user:email");
	authorize.searchParams.set("state", state);
	return Response.redirect(authorize.toString(), 302);
}

async function githubCallback(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const code = url.searchParams.get("code") ?? "";
	const state = url.searchParams.get("state") ?? "";
	const saved = state ? await consumeOauthState(await sha256Hex(state)) : null;
	const returnTo = saved?.return_to ?? `${siteUrl()}/account.html`;
	const back = (hash: string): Response => Response.redirect(`${returnTo}#${hash}`, 302);

	if (!githubConfigured()) return back("error=github_not_configured");
	if (!code || !saved) return back("error=github_state");

	try {
		const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
			method: "POST",
			headers: { accept: "application/json", "content-type": "application/json" },
			body: JSON.stringify({
				client_id: (env.GITHUB_CLIENT_ID ?? "").trim(),
				client_secret: (env.GITHUB_CLIENT_SECRET ?? "").trim(),
				code,
				redirect_uri: `${url.origin}/v1/auth/github/callback`,
			}),
		});
		const tokenData = (await tokenResponse.json()) as { access_token?: string };
		if (!tokenData.access_token) return back("error=github_token");

		const ghHeaders = {
			authorization: `Bearer ${tokenData.access_token}`,
			accept: "application/vnd.github+json",
			"user-agent": "mqa-maclite-site",
		};
		const ghUser = (await (
			await fetch("https://api.github.com/user", { headers: ghHeaders })
		).json()) as {
			id?: number;
			login?: string;
			name?: string | null;
			email?: string | null;
		};
		if (!ghUser.id) return back("error=github_user");

		let email = (ghUser.email ?? "").trim().toLowerCase();
		if (!email) {
			const emailResponse = await fetch("https://api.github.com/user/emails", {
				headers: ghHeaders,
			});
			const emails = (await emailResponse.json()) as Array<{
				email?: string;
				primary?: boolean;
				verified?: boolean;
			}>;
			if (Array.isArray(emails)) {
				const pick =
					emails.find((item) => item.primary && item.verified) ??
					emails.find((item) => item.verified);
				if (pick?.email) email = pick.email.toLowerCase();
			}
		}
		if (!email || !EMAIL_PATTERN.test(email)) return back("error=github_email");

		const githubId = String(ghUser.id);
		let user = await findUserByGithubId(githubId);
		if (!user) {
			const existing = await findUserByEmail(email);
			if (existing) {
				await linkGithubUser(existing.id, githubId);
				user = await findUserById(existing.id);
			} else {
				const name = asString(ghUser.name || ghUser.login || "GitHub user", 60) || "GitHub user";
				try {
					user = await createGithubUser({
						name,
						email,
						githubId,
						createdAt: new Date().toISOString(),
					});
				} catch {
					user = await findUserByGithubId(githubId);
				}
			}
		}
		if (!user) return back("error=github_user");

		const session = await issueUserSession(user.id);
		return back(`token=${encodeURIComponent(session.token)}`);
	} catch (error) {
		console.error(
			JSON.stringify({
				message: "github oauth failed",
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return back("error=github_failed");
	}
}
