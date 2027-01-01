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
import { randomToken, requireAdmin, requireUser, sha256Hex, timingSafeEqual } from "./auth.ts";
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from "./passwords.ts";
import {
	addSubscriber,
	allowedAppSlugs,
	applyUpdateToSubmission,
	approvedSubmissionSlugs,
	consumeEmailToken,
	consumeOauthState,
	consumeRateLimit,
	contactRateLimit,
	countMessagesSince,
	countPendingSubmissionsByUser,
	createEmailToken,
	createGithubUser,
	createOauthState,
	createUser,
	createUserSession,
	deleteAllUserSessions,
	deleteExpiredUserSessions,
	deleteMessage,
	deleteOtherUserSessions,
	deletePendingRegistration,
	deleteReviewById,
	deleteSubmissionRow,
	deleteUpdateRow,
	deleteUserAccount,
	deleteUserReview,
	deleteUserSession,
	downloadRateLimit,
	downloadsSince,
	ensureDevSchema,
	findEmailToken,
	findPendingRegistration,
	findPendingUpdateForSubmission,
	findSubmissionByFileKey,
	findSubmissionById,
	findSubmissionBySlug,
	findUpdateByFileKey,
	findUpdateById,
	findUserByEmail,
	findUserByGithubId,
	findUserById,
	findUserReview,
	getDownload,
	getRateCount,
	incrementDownload,
	incrementDownloadDaily,
	incrementPendingRegistrationAttempts,
	insertMessage,
	insertSubmission,
	insertSubmissionUpdate,
	linkGithubUser,
	listAllReviews,
	listApprovedSubmissions,
	listDownloads,
	listMessages,
	listReviews,
	listSubmissionsByUser,
	listSubmissionsForAdmin,
	listUpdatesByUser,
	listUpdatesForAdmin,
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
	setSubmissionReview,
	setUpdateReview,
	submissionCounts,
	subscriberCount,
	subscriberEmails,
	toPublicUser,
	updateCounts,
	updateSubmissionContent,
	updateSubmissionFiles,
	updateSubmissionUpdateContent,
	updateUserName,
	updateUserPassword,
	upsertPendingRegistration,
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
	sendUserEmail,
} from "./mail.ts";
import { aiAutoApprove, moderateImages, reviewSubmission } from "./ai.ts";
import type { ImageInput } from "./ai.ts";
import { inspectPackage, inspectRemotePackage, isAllowedDownloadHost } from "./inspect.ts";
import type { SubmissionRow, SubmissionStatus, SubmissionUpdateRow } from "./db.ts";

const SECURITY_HEADERS: Record<string, string> = {
	"x-content-type-options": "nosniff",
	"x-frame-options": "DENY",
	"referrer-policy": "no-referrer",
	"permissions-policy": "camera=(), microphone=(), geolocation=()",
	"strict-transport-security": "max-age=31536000; includeSubDomains",
	"cross-origin-resource-policy": "cross-origin",
};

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

			return withHeaders(await route(request, method, path, ctx), {
				...SECURITY_HEADERS,
				...cors,
			});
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
			return withHeaders(response, { ...SECURITY_HEADERS, ...cors });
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
	if (method === "GET" && path === "/v1/apps/community") {
		return await communityApps(request);
	}
	const fileMatch = path.match(/^\/v1\/files\/(.+)$/);
	if (method === "GET" && fileMatch) {
		return await serveFile(request, decodeURIComponent(fileMatch[1]));
	}

	// Community app submissions (user center)
	if (method === "POST" && path === "/v1/submissions") {
		return await createSubmission(request, ctx);
	}
	if (method === "GET" && path === "/v1/submissions/mine") {
		return await mySubmissions(request);
	}
	const resubmitMatch = path.match(/^\/v1\/submissions\/(\d+)\/resubmit$/);
	if (method === "POST" && resubmitMatch) {
		return await resubmitSubmission(request, Number(resubmitMatch[1]), ctx);
	}
	const updateCreateMatch = path.match(/^\/v1\/submissions\/(\d+)\/update$/);
	if (method === "POST" && updateCreateMatch) {
		return await createUpdate(request, Number(updateCreateMatch[1]), ctx);
	}
	const ownSubmissionMatch = path.match(/^\/v1\/submissions\/(\d+)$/);
	if (method === "DELETE" && ownSubmissionMatch) {
		return await deleteOwnSubmission(request, Number(ownSubmissionMatch[1]));
	}
	const updateResubmitMatch = path.match(/^\/v1\/updates\/(\d+)\/resubmit$/);
	if (method === "POST" && updateResubmitMatch) {
		return await resubmitUpdate(request, Number(updateResubmitMatch[1]), ctx);
	}
	const ownUpdateMatch = path.match(/^\/v1\/updates\/(\d+)$/);
	if (method === "DELETE" && ownUpdateMatch) {
		return await deleteOwnUpdate(request, Number(ownUpdateMatch[1]));
	}

	// Reviews
	const reviewsMatch = path.match(/^\/v1\/apps\/([^/]+)\/reviews$/);
	if (reviewsMatch) {
		const slug = parseSlug(decodeURIComponent(reviewsMatch[1]));
		if (!(await isKnownApp(slug))) {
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
		if (!(await isKnownApp(slug))) {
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
		if (!(await isKnownApp(slug))) {
			throw new ApiError(404, "app_not_found", "App not found");
		}
		return json({ slug, downloads: await getDownload(slug) });
	}

	// Accounts
	if (method === "POST" && path === "/v1/auth/register") {
		return await registerUser(request);
	}
	if (method === "POST" && path === "/v1/auth/register/start") {
		return await registerStart(request, ctx);
	}
	if (method === "POST" && path === "/v1/auth/register/verify") {
		return await registerVerify(request);
	}
	if (method === "POST" && path === "/v1/auth/forgot") {
		return await forgotPassword(request, ctx);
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
			submissions: {
				...(await submissionCounts()),
				pendingUpdates: (await updateCounts()).pending,
			},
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
	if (method === "GET" && path === "/v1/admin/submissions") {
		await requireAdmin(request);
		return await adminListSubmissions(request);
	}
	const approveSubmissionMatch = path.match(/^\/v1\/admin\/submissions\/(\d+)\/approve$/);
	if (method === "POST" && approveSubmissionMatch) {
		await requireAdmin(request);
		return await adminApproveSubmission(Number(approveSubmissionMatch[1]));
	}
	const rejectSubmissionMatch = path.match(/^\/v1\/admin\/submissions\/(\d+)\/reject$/);
	if (method === "POST" && rejectSubmissionMatch) {
		await requireAdmin(request);
		return await adminRejectSubmission(request, Number(rejectSubmissionMatch[1]));
	}
	const adminSubmissionMatch = path.match(/^\/v1\/admin\/submissions\/(\d+)$/);
	if (method === "DELETE" && adminSubmissionMatch) {
		await requireAdmin(request);
		return await adminDeleteSubmission(Number(adminSubmissionMatch[1]));
	}
	if (method === "GET" && path === "/v1/admin/updates") {
		await requireAdmin(request);
		return await adminListUpdates(request);
	}
	const approveUpdateMatch = path.match(/^\/v1\/admin\/updates\/(\d+)\/approve$/);
	if (method === "POST" && approveUpdateMatch) {
		await requireAdmin(request);
		return await adminApproveUpdate(Number(approveUpdateMatch[1]));
	}
	const rejectUpdateMatch = path.match(/^\/v1\/admin\/updates\/(\d+)\/reject$/);
	if (method === "POST" && rejectUpdateMatch) {
		await requireAdmin(request);
		return await adminRejectUpdate(request, Number(rejectUpdateMatch[1]));
	}
	const adminUpdateMatch = path.match(/^\/v1\/admin\/updates\/(\d+)$/);
	if (method === "DELETE" && adminUpdateMatch) {
		await requireAdmin(request);
		return await adminDeleteUpdate(Number(adminUpdateMatch[1]));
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

async function isKnownApp(slug: string): Promise<boolean> {
	if (allowedAppSlugs().includes(slug)) return true;
	return (await approvedSubmissionSlugs()).includes(slug);
}

/** Download stats only for real apps listed in ALLOWED_APP_SLUGS (mirrors content/apps.json). */
async function knownDownloadStats() {
	const allowed = new Set([...allowedAppSlugs(), ...(await approvedSubmissionSlugs())]);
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
	if (!(await isKnownApp(slug))) {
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

/** Verify a Cloudflare Turnstile token (human verification on sign-up). */
async function verifyTurnstile(request: Request, token: string): Promise<void> {
	// Local dev / tests may call the API without the widget.
	if (env.LOCAL_DEV === "true" && !token) return;
	const secret = (env.TURNSTILE_SECRET_KEY ?? "").trim();
	if (!secret || isPlaceholderSecret(secret)) {
		if (env.LOCAL_DEV === "true") return;
		throw new ApiError(
			503,
			"captcha_not_configured",
			"Human verification is not configured yet. Please try again later.",
		);
	}
	if (!token) {
		throw new ApiError(400, "captcha_required", "Please complete the human verification");
	}
	let ok = false;
	try {
		const body = new URLSearchParams({
			secret,
			response: token.slice(0, 2048),
			remoteip: clientIp(request),
		});
		const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: body.toString(),
			signal: AbortSignal.timeout(6000),
		});
		const data = (await res.json()) as { success?: boolean };
		ok = data.success === true;
	} catch {
		throw new ApiError(
			503,
			"captcha_unavailable",
			"Verification service is unavailable. Please try again.",
		);
	}
	if (!ok) {
		throw new ApiError(400, "captcha_invalid", "Human verification failed. Please try again.");
	}
}

const DISPOSABLE_EMAIL_DOMAINS = new Set([
	"mailinator.com",
	"guerrillamail.com",
	"guerrillamailblock.com",
	"sharklasers.com",
	"10minutemail.com",
	"tempmail.com",
	"temp-mail.org",
	"yopmail.com",
	"trashmail.com",
	"throwawaymail.com",
	"getnada.com",
	"dispostable.com",
	"maildrop.cc",
	"mintemail.com",
	"fakeinbox.com",
	"mailnesia.com",
	"tempmailo.com",
	"burnermail.io",
]);

/**
 * Lightweight email-domain checks so that fake addresses are less likely:
 * - reject well-known disposable/temporary mail providers
 * - in production, check via DNS-over-HTTPS that the domain has a usable MX record
 *   (fails open if the DNS lookup itself fails, so sign-up never breaks)
 */
async function validateEmailDomain(email: string): Promise<void> {
	const domain = email.split("@")[1]?.toLowerCase() ?? "";
	if (!domain) return;
	if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
		throw new ApiError(
			400,
			"email_disposable",
			"Please use a permanent email address, not a temporary mail service.",
		);
	}
	if (env.LOCAL_DEV === "true") return;
	try {
		const res = await fetch(
			`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`,
			{
				headers: { accept: "application/dns-json" },
				signal: AbortSignal.timeout(3000),
			},
		);
		if (!res.ok) return;
		const data = (await res.json()) as {
			Status?: number;
			Answer?: Array<{ type?: number; data?: string }>;
		};
		if (data.Status !== 0) {
			throw new ApiError(
				400,
				"email_domain_invalid",
				"This email domain does not exist. Please check the address.",
			);
		}
		const mx = (data.Answer ?? []).filter((a) => a.type === 15 && typeof a.data === "string");
		const usable = mx.some((a) => {
			const host = String(a.data).trim().split(/\s+/).pop() ?? "";
			return host !== "" && host !== ".";
		});
		if (mx.length === 0) {
			// Some domains accept mail on their A record; treat only explicit null MX ("0 .") as invalid.
			const aRes = await fetch(
				`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=A`,
				{ headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(3000) },
			);
			if (aRes.ok) {
				const aData = (await aRes.json()) as { Answer?: Array<{ type?: number }> };
				const hasA = (aData.Answer ?? []).some((a) => a.type === 1);
				if (!hasA) {
					throw new ApiError(
						400,
						"email_domain_invalid",
						"This email domain cannot receive mail. Please check the address.",
					);
				}
			}
			return;
		}
		if (!usable) {
			throw new ApiError(
				400,
				"email_domain_invalid",
				"This email domain cannot receive mail. Please check the address.",
			);
		}
	} catch (error) {
		if (error instanceof ApiError) throw error;
		// DNS lookup failed (network issue): allow the sign-up rather than block it.
	}
}

/** Simple one-step sign-up (no email code required): Turnstile + rate limit only. */
async function registerUser(request: Request): Promise<Response> {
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
	await validateEmailDomain(email);
	if (password.length < 8) {
		throw new ApiError(400, "password_too_short", "Password must be at least 8 characters");
	}
	if (password.length > 128) {
		throw new ApiError(400, "password_too_long", "Password is too long");
	}

	await verifyTurnstile(request, asString(fields.turnstileToken, 2048));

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
		throw new ApiError(409, "email_taken", "An account with this email already exists");
	}

	const session = await issueUserSession(user.id);
	return json(
		{ user: toPublicUser(user), token: session.token, expiresAt: session.expiresAt },
		{ status: 201 },
	);
}

const SIGNUP_CODE_TTL_MS = 10 * 60 * 1000;
const SIGNUP_RESEND_COOLDOWN_MS = 60 * 1000;
const SIGNUP_MAX_ATTEMPTS = 5;

function generateSignupCode(): string {
	const buffer = new Uint32Array(1);
	crypto.getRandomValues(buffer);
	return String(100000 + (buffer[0] % 900000));
}

function signupCodeHash(email: string, code: string): Promise<string> {
	return sha256Hex(`mqa-signup:${email}:${code}`);
}

const SIGNUP_CODE_EMAIL_TEXT = (code: string, name: string): string =>
	[
		`Hi ${name || "there"},`,
		"",
		`Your MQA MacLite verification code is: ${code}`,
		"",
		"The code expires in 10 minutes. Enter it on the sign-up page to finish creating your account.",
		"If you did not try to create an account, you can safely ignore this email.",
		"",
		"— MQA MacLite",
	].join("\n");

/** Step 1 of sign-up: validate the form, send a 6-digit code to the email address. */
async function registerStart(request: Request, ctx: ExecutionContext): Promise<Response> {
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
	await validateEmailDomain(email);
	if (password.length < 8) {
		throw new ApiError(400, "password_too_short", "Password must be at least 8 characters");
	}
	if (password.length > 128) {
		throw new ApiError(400, "password_too_long", "Password is too long");
	}

	await verifyTurnstile(request, asString(fields.turnstileToken, 2048));

	const ipHash = await sha256Hex(`mqa-register:${clientIp(request)}`);
	const quota = await consumeRateLimit("register", ipHash, registerRateLimit(), 60 * 60 * 1000);
	if (!quota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many sign-up attempts. Please try again later.");
	}

	if (await findUserByEmail(email)) {
		throw new ApiError(409, "email_taken", "An account with this email already exists");
	}

	const now = Date.now();
	const existing = await findPendingRegistration(email);
	if (existing && now - Date.parse(existing.last_sent_at) < SIGNUP_RESEND_COOLDOWN_MS) {
		throw new ApiError(
			429,
			"code_cooldown",
			"Please wait a moment before requesting another verification code.",
		);
	}
	const emailHash = await sha256Hex(`mqa-signup-email:${email}`);
	const codeQuota = await consumeRateLimit("signup-code", emailHash, 10, 60 * 60 * 1000);
	if (!codeQuota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many codes requested. Please try again later.");
	}

	const code = generateSignupCode();
	const passwordHash = await hashPassword(password);
	await upsertPendingRegistration({
		email,
		name,
		passwordHash,
		codeHash: await signupCodeHash(email, code),
		createdAt: new Date(now).toISOString(),
		lastSentAt: new Date(now).toISOString(),
		expiresAt: new Date(now + SIGNUP_CODE_TTL_MS).toISOString(),
	});

	const mail = {
		to: email,
		subject: `Your MQA MacLite verification code: ${code}`,
		text: SIGNUP_CODE_EMAIL_TEXT(code, name),
	};
	if (env.LOCAL_DEV === "true") {
		await sendUserEmail(mail);
	} else {
		// Respond immediately; the email round trip happens in the background.
		ctx.waitUntil(
			sendUserEmail(mail)
				.then(async (ok) => {
					if (!ok) {
						console.error(JSON.stringify({ message: "signup code email failed", email }));
						await deletePendingRegistration(email).catch(() => undefined);
					}
				})
				.catch(() => undefined),
		);
	}

	const payload: Record<string, unknown> = {
		ok: true,
		email,
		expiresInSeconds: SIGNUP_CODE_TTL_MS / 1000,
	};
	if (env.LOCAL_DEV === "true") payload.devCode = code;
	return json(payload);
}

/** Step 2 of sign-up: check the emailed 6-digit code, create the verified account and sign in. */
async function registerVerify(request: Request): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const email = asString(fields.email, 160).toLowerCase();
	const code = asString(fields.code, 10).replace(/\s+/g, "");

	if (!EMAIL_PATTERN.test(email) || !/^\d{6}$/.test(code)) {
		throw new ApiError(400, "code_invalid", "The verification code is incorrect.");
	}

	const ipHash = await sha256Hex(`mqa-register-verify:${clientIp(request)}`);
	const ipQuota = await consumeRateLimit("signup-verify-ip", ipHash, 30, 60 * 60 * 1000);
	if (!ipQuota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many attempts. Please try again later.");
	}

	const pending = await findPendingRegistration(email);
	if (!pending) {
		throw new ApiError(
			400,
			"code_expired",
			"This code is no longer valid. Please request a new verification code.",
		);
	}
	if (pending.attempts >= SIGNUP_MAX_ATTEMPTS) {
		throw new ApiError(
			429,
			"code_attempts",
			"Too many incorrect attempts. Please request a new verification code.",
		);
	}
	if (
		!Number.isFinite(Date.parse(pending.expires_at)) ||
		Date.parse(pending.expires_at) <= Date.now()
	) {
		await deletePendingRegistration(email);
		throw new ApiError(
			400,
			"code_expired",
			"The verification code has expired. Please request a new one.",
		);
	}

	const providedHash = await signupCodeHash(email, code);
	if (!(await timingSafeEqual(providedHash, pending.code_hash))) {
		await incrementPendingRegistrationAttempts(email);
		throw new ApiError(400, "code_invalid", "The verification code is incorrect.");
	}

	if (await findUserByEmail(email)) {
		await deletePendingRegistration(email);
		throw new ApiError(409, "email_taken", "An account with this email already exists");
	}

	let user;
	try {
		user = await createUser({
			name: pending.name,
			email,
			passwordHash: pending.password_hash,
			createdAt: new Date().toISOString(),
		});
	} catch {
		await deletePendingRegistration(email);
		throw new ApiError(409, "email_taken", "An account with this email already exists");
	}
	await setEmailVerified(user.id);
	await deletePendingRegistration(email);
	const verifiedUser = (await findUserById(user.id)) ?? user;
	const session = await issueUserSession(verifiedUser.id);
	return json(
		{ user: toPublicUser(verifiedUser), token: session.token, expiresAt: session.expiresAt },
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
	return json(
		{
			downloads,
			users: await userCount(),
			apps: allowedAppSlugs().length + (await approvedSubmissionSlugs()).length,
		},
		{ headers: { "cache-control": "public, max-age=30, stale-while-revalidate=60" } },
	);
}

async function publicDownloadStats(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const period = url.searchParams.get("period");
	if (period === "week") {
		const since = dayString(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
		const map = await downloadsSince(since);
		const slugs = [...allowedAppSlugs(), ...(await approvedSubmissionSlugs())];
		const apps = slugs
			.map((slug) => ({ slug, downloads: map[slug] ?? 0 }))
			.sort((a, b) => b.downloads - a.downloads || a.slug.localeCompare(b.slug));
		return json(
			{ period: "week", apps },
			{ headers: { "cache-control": "public, max-age=30, stale-while-revalidate=60" } },
		);
	}
	return json(
		{ period: "all", apps: await knownDownloadStats() },
		{ headers: { "cache-control": "public, max-age=30, stale-while-revalidate=60" } },
	);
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
	// Signed-in responses include personal data and must not be cached.
	const cacheable = !header.startsWith("Bearer ");
	return json(
		{ summary: data.summary, reviews: data.reviews, mine, limit, offset },
		cacheable
			? { headers: { "cache-control": "public, max-age=15, stale-while-revalidate=30" } }
			: undefined,
	);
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
	await sendUserEmail({
		to: email,
		subject: "Verify your MQA MacLite email",
		text: `Hi ${name},\n\nPlease confirm your email address by opening this link (valid for 24 hours):\n${link}\n\nIf you did not create an account, you can ignore this email.`,
	});
	return link;
}

async function forgotPassword(request: Request, ctx: ExecutionContext): Promise<Response> {
	const body = await readJson<unknown>(request);
	const fields = isRecord(body) ? body : {};
	const email = asString(fields.email, 160).toLowerCase();
	if (!EMAIL_PATTERN.test(email)) {
		throw new ApiError(400, "email_invalid", "Please enter a valid email address");
	}

	const ipHash = await sha256Hex(`mqa-forgot:${clientIp(request)}`);
	const quota = await consumeRateLimit("forgot-ip", ipHash, 20, 60 * 60 * 1000);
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
		const emailQuota = await consumeRateLimit("forgot-email", emailHash, 10, 60 * 60 * 1000);
		if (emailQuota.allowed) {
			const token = await issueEmailToken(user.id, "reset", 30 * 60 * 1000);
			const link = `${siteUrlFor(request)}/account.html?reset=${token}`;
			const mail = {
				to: email,
				subject: "Reset your MQA MacLite password",
				text: `Hi ${user.name},\n\nUse this link to choose a new password (valid for 30 minutes):\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
			};
			if (env.LOCAL_DEV === "true") {
				await sendUserEmail(mail);
				response.devLink = link;
			} else {
				// Respond immediately; deliver the email in the background.
				ctx.waitUntil(sendUserEmail(mail).catch(() => undefined));
			}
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
			// Only the account page is a valid OAuth return target; keep its query
			// string (e.g. ?next=submit.html) so we can redirect after sign-in.
			const query = parsed.pathname === "/account.html" ? parsed.search : "";
			returnTo = `${parsed.origin}/account.html${query}`;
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

// ---------- Community app submissions + uploaded files ----------

const MAX_ICON_BYTES = 2 * 1024 * 1024;
const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
const MAX_SCREENSHOTS = 5;
const MAX_PACKAGE_BYTES = 24 * 1024 * 1024;
const MAX_FORM_BYTES = 30 * 1024 * 1024;
const SUBMISSION_CATEGORIES = new Set([
	"Productivity",
	"Utilities",
	"Developer",
	"Design",
	"Media",
	"Menu Bar",
	"Games",
	"Other",
]);

function sniffImage(bytes: Uint8Array): string | null {
	if (
		bytes.length >= 8 &&
		bytes[0] === 0x89 &&
		bytes[1] === 0x50 &&
		bytes[2] === 0x4e &&
		bytes[3] === 0x47
	)
		return "image/png";
	if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
		return "image/jpeg";
	if (
		bytes.length >= 12 &&
		bytes[0] === 0x52 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x46 &&
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50
	)
		return "image/webp";
	return null;
}

function packageExtension(name: string, bytes: Uint8Array): string | null {
	const lower = name.toLowerCase();
	if (lower.endsWith(".zip")) {
		return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b ? "zip" : null;
	}
	if (lower.endsWith(".dmg")) return "dmg";
	if (lower.endsWith(".pkg")) return "pkg";
	return null;
}

function formatFileSize(bytes: number): string {
	if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	return `${bytes} B`;
}

async function readUploadForm(request: Request): Promise<FormData> {
	const length = Number(request.headers.get("content-length") ?? "");
	if (Number.isFinite(length) && length > MAX_FORM_BYTES) {
		throw new ApiError(413, "upload_too_large", "Upload is too large (max 24 MB package)");
	}
	try {
		return await request.formData();
	} catch {
		throw new ApiError(400, "bad_form", "Request must be multipart/form-data");
	}
}

function formText(form: FormData, key: string, maxLength: number, multiline = false): string {
	const value = form.get(key);
	if (typeof value !== "string") return "";
	return multiline ? asMultilineString(value, maxLength) : asString(value, maxLength);
}

type UploadPart = { name: string; bytes: Uint8Array; size: number };

async function formFile(form: FormData, key: string): Promise<UploadPart | null> {
	const value = form.get(key);
	if (!value || typeof value === "string") return null;
	const file = value as File;
	if (!file.size) return null;
	if (file.size > MAX_PACKAGE_BYTES) {
		throw new ApiError(413, "file_too_large", "File is too large (max 24 MB)");
	}
	return {
		name: file.name || "file",
		size: file.size,
		bytes: new Uint8Array(await file.arrayBuffer()),
	};
}

function formFiles(form: FormData, key: string): File[] {
	return form
		.getAll(key)
		.filter((value): value is File => typeof value !== "string" && value.size > 0);
}

type SubmissionFields = {
	name: string;
	tagline: string;
	category: string;
	version: string;
	minMacos: string;
	description: string;
	downloadUrl: string | null;
};

function parseSubmissionFields(form: FormData): SubmissionFields {
	const name = formText(form, "name", 60);
	const tagline = formText(form, "tagline", 120);
	const rawCategory = formText(form, "category", 40);
	const category = SUBMISSION_CATEGORIES.has(rawCategory) ? rawCategory : "Utilities";
	const version = formText(form, "version", 20);
	const minMacos = formText(form, "min_macos", 40);
	const description = formText(form, "description", 5000, true);
	const rawUrl = formText(form, "download_url", 500);

	if (name.length < 2) throw new ApiError(400, "name_required", "Please enter the app name");
	if (tagline.length < 4)
		throw new ApiError(400, "tagline_required", "Please enter a one-line tagline");
	if (description.length < 20) {
		throw new ApiError(
			400,
			"description_too_short",
			"Please describe the app in at least 20 characters",
		);
	}
	let downloadUrl: string | null = null;
	if (rawUrl) {
		let parsed: URL | null = null;
		try {
			parsed = new URL(rawUrl);
		} catch {
			parsed = null;
		}
		if (!parsed || parsed.protocol !== "https:") {
			throw new ApiError(400, "download_url_invalid", "Download link must start with https://");
		}
		if (!isAllowedDownloadHost(parsed.hostname)) {
			throw new ApiError(
				400,
				"download_host_not_allowed",
				"Download links must be GitHub Releases links (github.com)",
			);
		}
		downloadUrl = parsed.toString().slice(0, 500);
	}
	return {
		name,
		tagline,
		category,
		version: version || "1.0.0",
		minMacos: minMacos || "macOS 13+",
		description,
		downloadUrl,
	};
}

function parseScreenshotKeys(raw: string): string[] {
	try {
		const parsed: unknown = JSON.parse(raw || "[]");
		return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : [];
	} catch {
		return [];
	}
}

function uploadedFileUrl(origin: string, key: string | null): string | null {
	return key ? `${origin}/v1/files/${key}` : null;
}

async function putUpload(
	key: string,
	bytes: Uint8Array,
	metadata: Record<string, string>,
): Promise<void> {
	await env.UPLOADS.put(key, bytes.buffer as ArrayBuffer, { metadata });
}

async function deleteSubmissionFiles(row: SubmissionRow): Promise<void> {
	const keys: string[] = [];
	if (row.icon_key) keys.push(row.icon_key);
	if (row.file_key) keys.push(row.file_key);
	for (const key of parseScreenshotKeys(row.screenshot_keys)) keys.push(key);
	await Promise.all(keys.map((key) => env.UPLOADS.delete(key).catch(() => undefined)));
}

function serializeSubmission(row: SubmissionRow, origin: string, opts: { admin?: boolean } = {}) {
	const isPublic = row.status === "approved" || !!opts.admin;
	const iconUrl = isPublic ? uploadedFileUrl(origin, row.icon_key) : null;
	const shotUrls = isPublic
		? parseScreenshotKeys(row.screenshot_keys).map((key) => uploadedFileUrl(origin, key))
		: [];
	const fileUrl = isPublic ? uploadedFileUrl(origin, row.file_key) : null;
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		tagline: row.tagline,
		category: row.category,
		version: row.version,
		size: row.size,
		minMacos: row.min_macos,
		description: row.description,
		status: row.status,
		adminNote: row.admin_note,
		aiDecision: row.ai_decision,
		aiScore: row.ai_score,
		aiReason: row.ai_reason,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		reviewedAt: row.reviewed_at,
		icon: iconUrl,
		screenshots: shotUrls,
		file: fileUrl ?? row.download_url ?? null,
		hasFile: !!row.file_key,
		downloadUrl: row.download_url,
		fileName: row.file_name,
		packageInfo: parsePackageInfoJson(row.package_info),
	};
}

function parsePackageInfoJson(raw: string): Record<string, unknown> | null {
	if (!raw) return null;
	try {
		const parsed: unknown = JSON.parse(raw);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

async function communityApps(request: Request): Promise<Response> {
	const origin = new URL(request.url).origin;
	const rows = await listApprovedSubmissions();
	const apps = rows.map((row) => ({
		slug: row.slug,
		name: row.name,
		tagline: row.tagline,
		category: row.category || "Utilities",
		version: row.version,
		size: row.size,
		min_macos: row.min_macos,
		updated: (row.reviewed_at || row.updated_at || "").slice(0, 10),
		icon: uploadedFileUrl(origin, row.icon_key) ?? "",
		screenshots: parseScreenshotKeys(row.screenshot_keys).map((key) =>
			uploadedFileUrl(origin, key),
		),
		file: uploadedFileUrl(origin, row.file_key) ?? row.download_url ?? "",
		description: row.description,
		changelog: [],
		published: true,
		sort_order: 1000,
		community: true,
	}));
	return json(
		{ apps },
		{ headers: { "cache-control": "public, max-age=15, stale-while-revalidate=30" } },
	);
}

const FILE_KEY_PATTERN =
	/^(submissions|updates)\/\d+\/[a-z0-9]+-(icon|shot-\d+|package\.(zip|dmg|pkg))$/;

async function serveFile(request: Request, rawKey: string): Promise<Response> {
	const key = rawKey.trim();
	if (!FILE_KEY_PATTERN.test(key)) {
		throw new ApiError(404, "file_not_found", "File not found");
	}
	const ipHash = await sha256Hex(`mqa-file:${clientIp(request)}`);
	const quota = await consumeRateLimit("file-ip", ipHash, 600, 60 * 60 * 1000);
	if (!quota.allowed) {
		throw new ApiError(429, "rate_limited", "Too many requests. Please try again later.");
	}

	// Only files of approved apps are public. Pending / rejected uploads (and
	// pending / rejected updates) are visible to the admin only (admin token).
	let isPublic = false;
	let adminView = false;
	const owner = await findSubmissionByFileKey(key);
	if (owner) {
		isPublic = owner.status === "approved";
	} else {
		const updateOwner = await findUpdateByFileKey(key);
		if (!updateOwner) {
			throw new ApiError(404, "file_not_found", "File not found");
		}
		isPublic = updateOwner.status === "approved" && updateOwner.parent_status === "approved";
	}
	if (!isPublic && request.headers.get("x-admin-token")) {
		try {
			await requireAdmin(request);
			adminView = true;
		} catch {
			adminView = false;
		}
	}
	if (!isPublic && !adminView) {
		throw new ApiError(404, "file_not_found", "File not found");
	}

	const object = await env.UPLOADS.getWithMetadata<{ contentType?: string; fileName?: string }>(
		key,
		{
			type: "arrayBuffer",
		},
	);
	if (!object.value) {
		throw new ApiError(404, "file_not_found", "File not found");
	}
	const contentType = object.metadata?.contentType || "application/octet-stream";
	const headers = new Headers({
		"content-type": contentType,
		"cache-control": adminView ? "private, no-store" : "public, max-age=3600",
		"x-content-type-options": "nosniff",
		"content-security-policy": "default-src 'none'; sandbox",
	});
	if (contentType === "application/octet-stream") {
		const fileName = (object.metadata?.fileName || "download.bin").replace(/["\\\r\n]/g, "_");
		headers.set("content-disposition", `attachment; filename="${fileName}"`);
	}
	return new Response(object.value, { status: 200, headers });
}

async function uniqueSubmissionSlug(name: string): Promise<string> {
	const base =
		name
			.toLowerCase()
			.normalize("NFKD")
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 40) || "app";
	const taken = new Set(allowedAppSlugs());
	let candidate = base;
	let index = 2;
	while (taken.has(candidate) || (await findSubmissionBySlug(candidate))) {
		if (index > 50) {
			candidate = `${base}-${Date.now().toString(36)}`;
			break;
		}
		candidate = `${base}-${index}`;
		index += 1;
	}
	return candidate;
}

type StoredFiles = {
	iconKey: string | null;
	screenshotKeys: string[];
	fileKey: string | null;
	fileName: string | null;
	size: string;
	/** JSON summary of the newly uploaded package; null when resubmitting without a new package. */
	packageInfo: string | null;
};

/**
 * Validate and store any uploaded icon / screenshots / package for a submission.
 * When `existing` is given (resubmission), omitted parts keep their previous files.
 */
type ExistingFiles = {
	icon_key: string | null;
	screenshot_keys: string;
	file_key: string | null;
	file_name: string | null;
	size: string;
};

async function storeSubmissionFiles(
	form: FormData,
	folder: string,
	existing: ExistingFiles | null,
	deleteStale = true,
	imageSink?: ImageInput[],
): Promise<StoredFiles> {
	let iconKey = existing?.icon_key ?? null;
	let fileKey = existing?.file_key ?? null;
	let fileName = existing?.file_name ?? null;
	let size = existing?.size ?? "";
	let packageInfo: string | null = null;
	let screenshotKeys = existing ? parseScreenshotKeys(existing.screenshot_keys) : [];
	const staleKeys: string[] = [];
	const stamp = Date.now().toString(36);

	// Icon: PNG / JPEG / WebP, max 2 MB
	const iconFile = await formFile(form, "icon");
	if (iconFile) {
		if (iconFile.size > MAX_ICON_BYTES) {
			throw new ApiError(413, "icon_too_large", "Icon must be 2 MB or smaller");
		}
		const mime = sniffImage(iconFile.bytes);
		if (!mime) throw new ApiError(400, "icon_invalid", "Icon must be a PNG, JPEG or WebP image");
		if (iconKey) staleKeys.push(iconKey);
		iconKey = `${folder}/${stamp}-icon`;
		await putUpload(iconKey, iconFile.bytes, { contentType: mime });
		if (imageSink) imageSink.push({ bytes: iconFile.bytes, mime });
	}

	// Screenshots: up to 5, PNG / JPEG / WebP, max 4 MB each
	const shotFiles = formFiles(form, "screenshots");
	if (shotFiles.length > MAX_SCREENSHOTS) {
		throw new ApiError(
			400,
			"too_many_screenshots",
			`You can upload up to ${MAX_SCREENSHOTS} screenshots`,
		);
	}
	if (shotFiles.length > 0) {
		const prepared: Array<{ bytes: Uint8Array; mime: string }> = [];
		for (const shot of shotFiles) {
			if (shot.size > MAX_SCREENSHOT_BYTES) {
				throw new ApiError(413, "screenshot_too_large", "Each screenshot must be 4 MB or smaller");
			}
			const bytes = new Uint8Array(await shot.arrayBuffer());
			const mime = sniffImage(bytes);
			if (!mime) {
				throw new ApiError(
					400,
					"screenshot_invalid",
					"Screenshots must be PNG, JPEG or WebP images",
				);
			}
			prepared.push({ bytes, mime });
		}
		staleKeys.push(...screenshotKeys);
		screenshotKeys = [];
		for (let index = 0; index < prepared.length; index += 1) {
			const key = `${folder}/${stamp}-shot-${index}`;
			await putUpload(key, prepared[index].bytes, { contentType: prepared[index].mime });
			screenshotKeys.push(key);
			if (imageSink) imageSink.push({ bytes: prepared[index].bytes, mime: prepared[index].mime });
		}
	} else if (existing && formText(form, "clear_screenshots", 4) === "1") {
		staleKeys.push(...screenshotKeys);
		screenshotKeys = [];
	}

	// Package: .zip / .dmg / .pkg, max 24 MB (Workers KV limit is 25 MiB)
	const pkg = await formFile(form, "package");
	if (pkg) {
		const ext = packageExtension(pkg.name, pkg.bytes);
		if (!ext) {
			throw new ApiError(400, "package_invalid", "Package must be a .zip, .dmg or .pkg file");
		}
		const safeName = (pkg.name || `app.${ext}`).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
		const key = `${folder}/${stamp}-package.${ext}`;
		await putUpload(key, pkg.bytes, {
			contentType: "application/octet-stream",
			fileName: safeName,
		});
		if (fileKey) staleKeys.push(fileKey);
		fileKey = key;
		fileName = safeName;
		size = formatFileSize(pkg.size);
		packageInfo = JSON.stringify(await inspectPackage(pkg.bytes, ext));
	}

	if (deleteStale && staleKeys.length > 0) {
		await Promise.all(staleKeys.map((key) => env.UPLOADS.delete(key).catch(() => undefined)));
	}
	return { iconKey, screenshotKeys, fileKey, fileName, size, packageInfo };
}

/** Run the Workers AI pre-moderation and apply its verdict to the row. */
async function runAiModeration(
	row: SubmissionRow,
	forceReviewReason?: string,
): Promise<SubmissionRow> {
	const verdict = await reviewSubmission({
		name: row.name,
		tagline: row.tagline,
		category: row.category,
		version: row.version,
		description: row.description,
		size: row.size,
		minMacos: row.min_macos,
		download: row.file_name ? `uploaded package ${row.file_name}` : (row.download_url ?? ""),
		packageInfo: row.package_info,
		hasIcon: !!row.icon_key,
		hasScreenshots: parseScreenshotKeys(row.screenshot_keys).length > 0,
	});
	if (!verdict) return row;
	if (forceReviewReason && verdict.decision === "approve") {
		verdict.decision = "review";
		verdict.reason = [verdict.reason, forceReviewReason].filter(Boolean).join(" — ").slice(0, 240);
	}

	let status: SubmissionStatus = "pending";
	let reviewedAt: string | null = null;
	if (verdict.decision === "approve" && aiAutoApprove() && verdict.score >= 75) {
		status = "approved";
		reviewedAt = new Date().toISOString();
	} else if (verdict.decision === "reject") {
		status = "rejected";
		reviewedAt = new Date().toISOString();
	}
	await setSubmissionReview({
		id: row.id,
		status,
		adminNote: status === "pending" ? null : "",
		aiDecision: verdict.decision,
		aiScore: verdict.score,
		aiReason: verdict.reason,
		reviewedAt,
	});
	return (await findSubmissionById(row.id)) ?? row;
}

function notifySubmission(ctx: ExecutionContext, row: SubmissionRow, submitterEmail: string): void {
	const verdict = row.ai_decision
		? `AI verdict: ${row.ai_decision} (${row.ai_score ?? "-"}%) — ${row.ai_reason ?? ""}`
		: "AI verdict: not available";
	ctx.waitUntil(
		notifyOwner(
			`New app submission: ${row.name} [${row.status}]`,
			[
				`${row.name} (${row.version}) by ${submitterEmail}`,
				row.tagline,
				`Status: ${row.status}`,
				verdict,
				`Review: ${siteUrl()}/admin.html`,
			].join("\n"),
		).catch(() => undefined),
	);
}

const IMAGE_REJECTED_MESSAGE =
	"Images must be appropriate for a general audience (no adult or explicit content).";

function imageForceReviewReason(
	verdict: "safe" | "unsafe" | "unavailable",
	count: number,
): string | undefined {
	if (verdict === "unavailable" && count > 0) return "images could not be auto-verified";
	return undefined;
}

const EXTERNAL_LINK_REVIEW_REASON = "external download link — please confirm manually";

function buildForceReviewReason(...parts: Array<string | undefined>): string | undefined {
	const list = parts.filter((part): part is string => !!part);
	return list.length ? list.join("; ") : undefined;
}

/**
 * External packages (GitHub Releases, up to 1 GB) are inspected remotely with small
 * HTTP Range requests instead of being uploaded to KV.
 */
async function inspectExternalLink(url: string): Promise<{ packageInfo: string; size: string }> {
	if (env.LOCAL_DEV === "true") {
		// Local dev / tests have no outbound network: accept the link without remote inspection.
		return { packageInfo: JSON.stringify({ format: "link", valid: true, flags: [] }), size: "" };
	}
	const result = await inspectRemotePackage(url);
	if (!result.ok) throw new ApiError(400, result.code, result.message);
	return { packageInfo: JSON.stringify(result.packageInfo), size: formatFileSize(result.size) };
}

const UPLOADS_PER_DAY = 5;
const PENDING_SUBMISSIONS_LIMIT = 5;
const IP_UPLOADS_PER_DAY = 30;

/**
 * One shared daily quota for every upload: new apps, edits (resubmit) and updates
 * of published apps all count toward the same per-day limit per user.
 */
async function consumeUploadQuota(request: Request, userId: number): Promise<void> {
	const userQuota = await consumeRateLimit(
		"upload",
		String(userId),
		UPLOADS_PER_DAY,
		24 * 60 * 60 * 1000,
	);
	if (!userQuota.allowed) {
		throw new ApiError(
			429,
			"upload_limit",
			`Daily upload limit reached (${UPLOADS_PER_DAY} per day, new apps and updates count together). Please try again tomorrow.`,
		);
	}
	const ipHash = await sha256Hex(`mqa-upload:${clientIp(request)}`);
	const ipQuota = await consumeRateLimit(
		"upload-ip",
		ipHash,
		IP_UPLOADS_PER_DAY,
		24 * 60 * 60 * 1000,
	);
	if (!ipQuota.allowed) {
		throw new ApiError(
			429,
			"rate_limited",
			"Too many uploads from this network. Please try again tomorrow.",
		);
	}
}

async function createSubmission(request: Request, ctx: ExecutionContext): Promise<Response> {
	const auth = await requireUser(request);
	const form = await readUploadForm(request);
	const fields = parseSubmissionFields(form);
	const hasPackage = formFiles(form, "package").length > 0 || !!(await formFile(form, "package"));
	if (!hasPackage && !fields.downloadUrl) {
		throw new ApiError(
			400,
			"download_required",
			"Please upload a package or paste a download link",
		);
	}

	await consumeUploadQuota(request, auth.user.id);
	if ((await countPendingSubmissionsByUser(auth.user.id)) >= PENDING_SUBMISSIONS_LIMIT) {
		throw new ApiError(
			429,
			"pending_limit",
			`You already have ${PENDING_SUBMISSIONS_LIMIT} submissions waiting for review. Please wait for them to be reviewed.`,
		);
	}

	// Basic content check (also used as a cheap pre-filter when AI is unavailable).
	const slug = await uniqueSubmissionSlug(fields.name);
	const created = await insertSubmission({
		slug,
		userId: auth.user.id,
		...fields,
		size: "",
		iconKey: null,
		screenshotKeys: "[]",
		fileKey: null,
		fileName: null,
	});

	let row: SubmissionRow;
	const images: ImageInput[] = [];
	let externalLink = false;
	try {
		const stored = await storeSubmissionFiles(
			form,
			`submissions/${created.id}`,
			null,
			true,
			images,
		);
		let packageInfo = stored.packageInfo ?? "";
		let size = stored.size;
		if (!stored.fileKey && fields.downloadUrl) {
			const remote = await inspectExternalLink(fields.downloadUrl);
			packageInfo = remote.packageInfo;
			size = remote.size;
			externalLink = true;
		}
		await updateSubmissionFiles(created.id, {
			iconKey: stored.iconKey,
			screenshotKeys: JSON.stringify(stored.screenshotKeys),
			fileKey: stored.fileKey,
			fileName: stored.fileName,
			size,
			packageInfo,
		});
		row = (await findSubmissionById(created.id)) ?? created;
	} catch (error) {
		await deleteSubmissionFiles(created);
		await deleteSubmissionRow(created.id).catch(() => undefined);
		throw error;
	}

	const imageVerdict = await moderateImages(images);
	if (imageVerdict === "unsafe") {
		await deleteSubmissionFiles(row);
		await deleteSubmissionRow(row.id).catch(() => undefined);
		audit("submission.imageRejected", { userId: auth.user.id });
		throw new ApiError(400, "image_rejected", IMAGE_REJECTED_MESSAGE);
	}

	row = await runAiModeration(
		row,
		buildForceReviewReason(
			imageForceReviewReason(imageVerdict, images.length),
			externalLink ? EXTERNAL_LINK_REVIEW_REASON : undefined,
		),
	);
	audit("submission.created", {
		id: row.id,
		slug: row.slug,
		userId: auth.user.id,
		status: row.status,
		aiDecision: row.ai_decision,
		aiScore: row.ai_score,
	});
	notifySubmission(ctx, row, auth.user.email);
	return json(
		{ submission: serializeSubmission(row, new URL(request.url).origin) },
		{ status: 201 },
	);
}

async function mySubmissions(request: Request): Promise<Response> {
	const auth = await requireUser(request);
	const origin = new URL(request.url).origin;
	const rows = await listSubmissionsByUser(auth.user.id);
	const updates = await listUpdatesByUser(auth.user.id);
	return json({
		submissions: rows.map((row) => serializeSubmission(row, origin)),
		updates: updates.map((row) => serializeUpdate(row, origin)),
	});
}

async function resubmitSubmission(
	request: Request,
	id: number,
	ctx: ExecutionContext,
): Promise<Response> {
	const auth = await requireUser(request);
	const existing = await findSubmissionById(id);
	if (!existing || existing.user_id !== auth.user.id) {
		throw new ApiError(404, "submission_not_found", "Submission not found");
	}
	if (existing.status === "approved") {
		throw new ApiError(
			403,
			"approved_locked",
			"Approved apps can only be changed by the site owner. Contact us to update or remove it.",
		);
	}
	await consumeUploadQuota(request, auth.user.id);
	const form = await readUploadForm(request);
	const fields = parseSubmissionFields(form);
	const images: ImageInput[] = [];
	let externalLink = false;
	const stored = await storeSubmissionFiles(
		form,
		`submissions/${existing.id}`,
		existing,
		true,
		images,
	);
	if (!stored.fileKey && !fields.downloadUrl) {
		throw new ApiError(
			400,
			"download_required",
			"Please upload a package or paste a download link",
		);
	}
	let packageInfo = stored.packageInfo ?? "";
	let size = stored.size;
	if (!stored.fileKey && fields.downloadUrl) {
		const remote = await inspectExternalLink(fields.downloadUrl);
		packageInfo = remote.packageInfo;
		size = remote.size;
		externalLink = true;
	}
	await updateSubmissionContent(existing.id, {
		...fields,
		size,
		iconKey: stored.iconKey,
		screenshotKeys: JSON.stringify(stored.screenshotKeys),
		fileKey: stored.fileKey,
		fileName: stored.fileName,
	});
	if (stored.packageInfo !== null || externalLink) {
		await updateSubmissionFiles(existing.id, {
			iconKey: stored.iconKey,
			screenshotKeys: JSON.stringify(stored.screenshotKeys),
			fileKey: stored.fileKey,
			fileName: stored.fileName,
			size,
			packageInfo,
		});
	}
	let row = (await findSubmissionById(existing.id)) ?? existing;
	const imageVerdict = await moderateImages(images);
	if (imageVerdict === "unsafe") {
		await deleteSubmissionFiles(row);
		await deleteSubmissionRow(row.id).catch(() => undefined);
		audit("submission.imageRejected", { userId: auth.user.id });
		throw new ApiError(400, "image_rejected", IMAGE_REJECTED_MESSAGE);
	}
	row = await runAiModeration(
		row,
		buildForceReviewReason(
			imageForceReviewReason(imageVerdict, images.length),
			externalLink ? EXTERNAL_LINK_REVIEW_REASON : undefined,
		),
	);
	audit("submission.resubmitted", {
		id: row.id,
		userId: auth.user.id,
		status: row.status,
		aiDecision: row.ai_decision,
		aiScore: row.ai_score,
	});
	notifySubmission(ctx, row, auth.user.email);
	return json({ submission: serializeSubmission(row, new URL(request.url).origin) });
}

async function deleteOwnSubmission(request: Request, id: number): Promise<Response> {
	const auth = await requireUser(request);
	const row = await findSubmissionById(id);
	if (!row || row.user_id !== auth.user.id) {
		throw new ApiError(404, "submission_not_found", "Submission not found");
	}
	if (row.status === "approved") {
		throw new ApiError(
			403,
			"approved_locked",
			"Approved apps can only be removed by the site owner. Contact us to take it down.",
		);
	}
	await deleteSubmissionFiles(row);
	await deleteSubmissionRow(row.id);
	return json({ ok: true });
}

async function adminListSubmissions(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const origin = url.origin;
	const rawStatus = (url.searchParams.get("status") ?? "all").trim().toLowerCase();
	const status: "all" | SubmissionStatus =
		rawStatus === "pending" || rawStatus === "approved" || rawStatus === "rejected"
			? rawStatus
			: "all";
	const limit = asInt(url.searchParams.get("limit"), 1, 100, 50);
	const offset = asInt(url.searchParams.get("offset"), 0, 100000, 0);
	const rows = await listSubmissionsForAdmin(status, limit, offset);
	return json({
		submissions: rows.map((row) => ({
			...serializeSubmission(row, origin, { admin: true }),
			userEmail: row.user_email,
			userName: row.user_name,
		})),
		counts: await submissionCounts(),
		status,
		limit,
		offset,
	});
}

async function adminApproveSubmission(id: number): Promise<Response> {
	const row = await findSubmissionById(id);
	if (!row) throw new ApiError(404, "submission_not_found", "Submission not found");
	if (row.status !== "approved") {
		await setSubmissionReview({
			id,
			status: "approved",
			adminNote: "",
			aiDecision: row.ai_decision,
			aiScore: row.ai_score,
			aiReason: row.ai_reason,
			reviewedAt: new Date().toISOString(),
		});
	}
	const updated = (await findSubmissionById(id)) ?? row;
	audit("submission.approved", { id: updated.id, slug: updated.slug });
	return json({
		ok: true,
		submission: serializeSubmission(
			updated,
			new URL(`${env.SITE_URL ?? "https://happppy-mac.github.io"}`).origin,
		),
	});
}

async function adminRejectSubmission(request: Request, id: number): Promise<Response> {
	const row = await findSubmissionById(id);
	if (!row) throw new ApiError(404, "submission_not_found", "Submission not found");
	let note = "";
	stored: {
		const text = await request.text().catch(() => "");
		if (!text.trim()) break stored;
		try {
			const parsed: unknown = JSON.parse(text);
			if (isRecord(parsed)) note = asString(parsed.note, 500);
		} catch {
			// Ignore malformed body; reject without a note.
		}
	}
	await setSubmissionReview({
		id,
		status: "rejected",
		adminNote: note,
		aiDecision: row.ai_decision,
		aiScore: row.ai_score,
		aiReason: row.ai_reason,
		reviewedAt: new Date().toISOString(),
	});
	const updated = (await findSubmissionById(id)) ?? row;
	audit("submission.rejected", { id: updated.id, slug: updated.slug, hasNote: note.length > 0 });
	return json({ ok: true, submission: serializeSubmission(updated, new URL(request.url).origin) });
}

async function adminDeleteSubmission(id: number): Promise<Response> {
	const row = await findSubmissionById(id);
	if (!row) throw new ApiError(404, "submission_not_found", "Submission not found");
	await deleteSubmissionFiles(row);
	await deleteSubmissionRow(row.id);
	audit("submission.deleted", { id: row.id, slug: row.slug, status: row.status });
	return json({ ok: true });
}

/** Structured audit trail for moderation actions (visible in Worker observability logs). */
function audit(event: string, data: Record<string, unknown>): void {
	console.log(JSON.stringify({ message: "audit", event, ...data }));
}

// ---------- Staged updates for published apps ----------

function serializeUpdate(row: SubmissionUpdateRow, origin: string, opts: { admin?: boolean } = {}) {
	const isPublic = row.status === "approved" || !!opts.admin;
	const iconUrl = isPublic ? uploadedFileUrl(origin, row.icon_key) : null;
	const shotUrls = isPublic
		? parseScreenshotKeys(row.screenshot_keys).map((key) => uploadedFileUrl(origin, key))
		: [];
	const fileUrl = isPublic ? uploadedFileUrl(origin, row.file_key) : null;
	return {
		id: row.id,
		submissionId: row.submission_id,
		name: row.name,
		tagline: row.tagline,
		category: row.category,
		version: row.version,
		size: row.size,
		minMacos: row.min_macos,
		description: row.description,
		status: row.status,
		adminNote: row.admin_note,
		aiDecision: row.ai_decision,
		aiScore: row.ai_score,
		aiReason: row.ai_reason,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		reviewedAt: row.reviewed_at,
		icon: iconUrl,
		screenshots: shotUrls,
		file: fileUrl ?? row.download_url ?? null,
		hasFile: !!row.file_key,
		downloadUrl: row.download_url,
		fileName: row.file_name,
		packageInfo: parsePackageInfoJson(row.package_info),
	};
}

function updateOwnedKeys(row: SubmissionUpdateRow): string[] {
	const keys: string[] = [];
	if (row.icon_key) keys.push(row.icon_key);
	if (row.file_key) keys.push(row.file_key);
	for (const key of parseScreenshotKeys(row.screenshot_keys)) keys.push(key);
	const prefix = `updates/${row.id}/`;
	return keys.filter((key) => key.startsWith(prefix));
}

async function deleteUpdateOwnFiles(row: SubmissionUpdateRow): Promise<void> {
	const keys = updateOwnedKeys(row);
	await Promise.all(keys.map((key) => env.UPLOADS.delete(key).catch(() => undefined)));
}

async function runAiModerationForUpdate(
	row: SubmissionUpdateRow,
	forceReviewReason?: string,
): Promise<SubmissionUpdateRow> {
	const verdict = await reviewSubmission({
		name: row.name,
		tagline: row.tagline,
		category: row.category,
		version: row.version,
		description: row.description,
		size: row.size,
		minMacos: row.min_macos,
		download: row.file_name ? `uploaded package ${row.file_name}` : (row.download_url ?? ""),
		packageInfo: row.package_info,
		hasIcon: !!row.icon_key,
		hasScreenshots: parseScreenshotKeys(row.screenshot_keys).length > 0,
	});
	if (!verdict) return row;
	if (forceReviewReason && verdict.decision === "approve") {
		verdict.decision = "review";
		verdict.reason = [verdict.reason, forceReviewReason].filter(Boolean).join(" — ").slice(0, 240);
	}

	let status: SubmissionStatus = "pending";
	let reviewedAt: string | null = null;
	if (verdict.decision === "approve" && aiAutoApprove() && verdict.score >= 75) {
		status = "approved";
		reviewedAt = new Date().toISOString();
	} else if (verdict.decision === "reject") {
		status = "rejected";
		reviewedAt = new Date().toISOString();
	}
	await setUpdateReview({
		id: row.id,
		status,
		adminNote: status === "pending" ? null : "",
		aiDecision: verdict.decision,
		aiScore: verdict.score,
		aiReason: verdict.reason,
		reviewedAt,
	});
	const updated = (await findUpdateById(row.id)) ?? row;
	if (status === "approved") {
		// Auto-approved update: push it live right away, same as an admin approval.
		await applyApprovedUpdate(updated);
	}
	return updated;
}

/**
 * Switch a submission to an approved update's content and delete files that are
 * no longer referenced (old submission files + files of superseded updates).
 */
async function applyApprovedUpdate(row: SubmissionUpdateRow): Promise<void> {
	const submission = await findSubmissionById(row.submission_id);
	if (!submission) return;
	const oldKeys = new Set<string>();
	if (submission.icon_key) oldKeys.add(submission.icon_key);
	if (submission.file_key) oldKeys.add(submission.file_key);
	for (const key of parseScreenshotKeys(submission.screenshot_keys)) oldKeys.add(key);
	const history = await listUpdatesForAdmin("approved", 100, 0);
	for (const item of history) {
		if (item.submission_id !== submission.id) continue;
		if (item.icon_key) oldKeys.add(item.icon_key);
		if (item.file_key) oldKeys.add(item.file_key);
		for (const key of parseScreenshotKeys(item.screenshot_keys)) oldKeys.add(key);
	}
	await applyUpdateToSubmission(row, row.reviewed_at ?? new Date().toISOString());
	const newKeys = new Set<string>();
	if (row.icon_key) newKeys.add(row.icon_key);
	if (row.file_key) newKeys.add(row.file_key);
	for (const key of parseScreenshotKeys(row.screenshot_keys)) newKeys.add(key);
	const stale = [...oldKeys].filter((key) => !newKeys.has(key));
	await Promise.all(stale.map((key) => env.UPLOADS.delete(key).catch(() => undefined)));
}

function notifyUpdateOwner(
	ctx: ExecutionContext,
	submission: SubmissionRow,
	update: SubmissionUpdateRow,
	submitterEmail: string,
): void {
	const verdict = update.ai_decision
		? `AI verdict: ${update.ai_decision} (${update.ai_score ?? "-"}%) — ${update.ai_reason ?? ""}`
		: "AI verdict: not available";
	ctx.waitUntil(
		notifyOwner(
			`App update: ${submission.name} → v${update.version} [${update.status}]`,
			[
				`${update.name} ${submission.version} → ${update.version} by ${submitterEmail}`,
				`Live app slug: ${submission.slug}`,
				`Status: ${update.status}`,
				verdict,
				`Review: ${siteUrl()}/admin.html`,
			].join("\n"),
		).catch(() => undefined),
	);
}

async function createUpdate(
	request: Request,
	submissionId: number,
	ctx: ExecutionContext,
): Promise<Response> {
	const auth = await requireUser(request);
	const submission = await findSubmissionById(submissionId);
	if (!submission || submission.user_id !== auth.user.id) {
		throw new ApiError(404, "submission_not_found", "Submission not found");
	}
	if (submission.status !== "approved") {
		throw new ApiError(
			409,
			"not_published",
			"Only published apps can be updated. Edit and resubmit the original submission instead.",
		);
	}
	if (await findPendingUpdateForSubmission(submissionId)) {
		throw new ApiError(
			409,
			"update_pending",
			"This app already has an update waiting for review. Please wait for the result.",
		);
	}

	const form = await readUploadForm(request);
	const fields = parseSubmissionFields(form);
	await consumeUploadQuota(request, auth.user.id);

	const snapshot: ExistingFiles = {
		icon_key: submission.icon_key,
		screenshot_keys: submission.screenshot_keys,
		file_key: submission.file_key,
		file_name: submission.file_name,
		size: submission.size,
	};
	const created = await insertSubmissionUpdate({
		submissionId,
		userId: auth.user.id,
		...fields,
		size: snapshot.size,
		iconKey: snapshot.icon_key,
		screenshotKeys: snapshot.screenshot_keys,
		fileKey: snapshot.file_key,
		fileName: snapshot.file_name,
		downloadUrl: fields.downloadUrl,
		packageInfo: submission.package_info,
	});

	let updateRow: SubmissionUpdateRow;
	const images: ImageInput[] = [];
	let externalLink = false;
	try {
		const stored = await storeSubmissionFiles(
			form,
			`updates/${created.id}`,
			snapshot,
			false,
			images,
		);
		if (!stored.fileKey && !fields.downloadUrl) {
			throw new ApiError(
				400,
				"download_required",
				"Please upload a package or paste a download link",
			);
		}
		let packageInfo = stored.packageInfo ?? submission.package_info;
		let size = stored.size;
		let fileKey = stored.fileKey;
		let fileName = stored.fileName;
		if (stored.packageInfo === null && fields.downloadUrl) {
			// No new package uploaded: the update switches to the external download link.
			const remote = await inspectExternalLink(fields.downloadUrl);
			packageInfo = remote.packageInfo;
			size = remote.size;
			fileKey = null;
			fileName = null;
			externalLink = true;
		}
		await updateSubmissionUpdateContent(created.id, {
			...fields,
			size,
			iconKey: stored.iconKey,
			screenshotKeys: JSON.stringify(stored.screenshotKeys),
			fileKey,
			fileName,
			packageInfo,
		});
		updateRow = (await findUpdateById(created.id)) ?? created;
	} catch (error) {
		await deleteUpdateOwnFiles(created);
		await deleteUpdateRow(created.id).catch(() => undefined);
		throw error;
	}

	const imageVerdict = await moderateImages(images);
	if (imageVerdict === "unsafe") {
		await deleteUpdateOwnFiles(updateRow);
		await deleteUpdateRow(updateRow.id).catch(() => undefined);
		audit("update.imageRejected", { userId: auth.user.id });
		throw new ApiError(400, "image_rejected", IMAGE_REJECTED_MESSAGE);
	}

	updateRow = await runAiModerationForUpdate(
		updateRow,
		buildForceReviewReason(
			imageForceReviewReason(imageVerdict, images.length),
			externalLink ? EXTERNAL_LINK_REVIEW_REASON : undefined,
		),
	);
	audit("update.created", {
		id: updateRow.id,
		submissionId,
		userId: auth.user.id,
		status: updateRow.status,
		aiDecision: updateRow.ai_decision,
		aiScore: updateRow.ai_score,
	});
	notifyUpdateOwner(ctx, submission, updateRow, auth.user.email);
	return json({ update: serializeUpdate(updateRow, new URL(request.url).origin) }, { status: 201 });
}

async function resubmitUpdate(
	request: Request,
	id: number,
	ctx: ExecutionContext,
): Promise<Response> {
	const auth = await requireUser(request);
	const existing = await findUpdateById(id);
	if (!existing || existing.user_id !== auth.user.id) {
		throw new ApiError(404, "update_not_found", "Update not found");
	}
	if (existing.status === "approved") {
		throw new ApiError(403, "update_locked", "Approved updates cannot be changed.");
	}
	const form = await readUploadForm(request);
	const fields = parseSubmissionFields(form);
	await consumeUploadQuota(request, auth.user.id);

	const images: ImageInput[] = [];
	let externalLink = false;
	const stored = await storeSubmissionFiles(form, `updates/${existing.id}`, existing, true, images);
	if (!stored.fileKey && !fields.downloadUrl) {
		throw new ApiError(
			400,
			"download_required",
			"Please upload a package or paste a download link",
		);
	}
	let packageInfo = stored.packageInfo ?? existing.package_info;
	let size = stored.size;
	let fileKey = stored.fileKey;
	let fileName = stored.fileName;
	if (stored.packageInfo === null && fields.downloadUrl) {
		const remote = await inspectExternalLink(fields.downloadUrl);
		packageInfo = remote.packageInfo;
		size = remote.size;
		fileKey = null;
		fileName = null;
		externalLink = true;
	}
	await updateSubmissionUpdateContent(existing.id, {
		...fields,
		size,
		iconKey: stored.iconKey,
		screenshotKeys: JSON.stringify(stored.screenshotKeys),
		fileKey,
		fileName,
		packageInfo,
	});
	let updated = (await findUpdateById(existing.id)) ?? existing;
	const imageVerdict = await moderateImages(images);
	if (imageVerdict === "unsafe") {
		await deleteUpdateOwnFiles(updated);
		await deleteUpdateRow(updated.id).catch(() => undefined);
		audit("update.imageRejected", { userId: auth.user.id });
		throw new ApiError(400, "image_rejected", IMAGE_REJECTED_MESSAGE);
	}
	updated = await runAiModerationForUpdate(
		updated,
		buildForceReviewReason(
			imageForceReviewReason(imageVerdict, images.length),
			externalLink ? EXTERNAL_LINK_REVIEW_REASON : undefined,
		),
	);
	audit("update.resubmitted", {
		id: updated.id,
		userId: auth.user.id,
		status: updated.status,
		aiDecision: updated.ai_decision,
		aiScore: updated.ai_score,
	});
	const submission = await findSubmissionById(updated.submission_id);
	if (submission) notifyUpdateOwner(ctx, submission, updated, auth.user.email);
	return json({ update: serializeUpdate(updated, new URL(request.url).origin) });
}

async function deleteOwnUpdate(request: Request, id: number): Promise<Response> {
	const auth = await requireUser(request);
	const row = await findUpdateById(id);
	if (!row || row.user_id !== auth.user.id) {
		throw new ApiError(404, "update_not_found", "Update not found");
	}
	if (row.status === "approved") {
		throw new ApiError(403, "update_locked", "Approved updates cannot be deleted.");
	}
	await deleteUpdateOwnFiles(row);
	await deleteUpdateRow(row.id);
	audit("update.deleted", { id: row.id, userId: auth.user.id });
	return json({ ok: true });
}

async function adminListUpdates(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const origin = url.origin;
	const rawStatus = (url.searchParams.get("status") ?? "all").trim().toLowerCase();
	const status: "all" | SubmissionStatus =
		rawStatus === "pending" || rawStatus === "approved" || rawStatus === "rejected"
			? rawStatus
			: "all";
	const limit = asInt(url.searchParams.get("limit"), 1, 100, 50);
	const offset = asInt(url.searchParams.get("offset"), 0, 100000, 0);
	const rows = await listUpdatesForAdmin(status, limit, offset);
	return json({
		updates: rows.map((row) => ({
			...serializeUpdate(row, origin, { admin: true }),
			userEmail: row.user_email,
			userName: row.user_name,
			slug: row.slug,
			currentName: row.current_name,
			currentVersion: row.current_version,
		})),
		counts: await updateCounts(),
		status,
		limit,
		offset,
	});
}

async function adminApproveUpdate(id: number): Promise<Response> {
	const row = await findUpdateById(id);
	if (!row) throw new ApiError(404, "update_not_found", "Update not found");
	const now = new Date().toISOString();
	if (row.status !== "approved") {
		const submission = await findSubmissionById(row.submission_id);
		if (!submission) throw new ApiError(404, "submission_not_found", "Submission not found");
		await applyApprovedUpdate({ ...row, reviewed_at: now });
		await setUpdateReview({
			id,
			status: "approved",
			adminNote: "",
			aiDecision: row.ai_decision,
			aiScore: row.ai_score,
			aiReason: row.ai_reason,
			reviewedAt: now,
		});
	}
	const updated = (await findUpdateById(id)) ?? row;
	audit("update.approved", { id: updated.id, submissionId: updated.submission_id });
	return json({
		ok: true,
		update: serializeUpdate(
			updated,
			new URL(`${env.SITE_URL ?? "https://happppy-mac.github.io"}`).origin,
			{ admin: true },
		),
	});
}

async function adminRejectUpdate(request: Request, id: number): Promise<Response> {
	const row = await findUpdateById(id);
	if (!row) throw new ApiError(404, "update_not_found", "Update not found");
	let note = "";
	stored: {
		const text = await request.text().catch(() => "");
		if (!text.trim()) break stored;
		try {
			const parsed: unknown = JSON.parse(text);
			if (isRecord(parsed)) note = asString(parsed.note, 500);
		} catch {
			// Ignore malformed body; reject without a note.
		}
	}
	await setUpdateReview({
		id,
		status: "rejected",
		adminNote: note,
		aiDecision: row.ai_decision,
		aiScore: row.ai_score,
		aiReason: row.ai_reason,
		reviewedAt: new Date().toISOString(),
	});
	const updated = (await findUpdateById(id)) ?? row;
	audit("update.rejected", { id: updated.id, hasNote: note.length > 0 });
	return json({
		ok: true,
		update: serializeUpdate(updated, new URL(request.url).origin, { admin: true }),
	});
}

async function adminDeleteUpdate(id: number): Promise<Response> {
	const row = await findUpdateById(id);
	if (!row) throw new ApiError(404, "update_not_found", "Update not found");
	// Approved updates may still own the live file keys of the submission: keep those,
	// delete only files that the live submission no longer references.
	if (row.status !== "approved") {
		await deleteUpdateOwnFiles(row);
	} else {
		const submission = await findSubmissionById(row.submission_id);
		const liveKeys = new Set<string>();
		if (submission) {
			if (submission.icon_key) liveKeys.add(submission.icon_key);
			if (submission.file_key) liveKeys.add(submission.file_key);
			for (const key of parseScreenshotKeys(submission.screenshot_keys)) liveKeys.add(key);
		}
		const orphaned = updateOwnedKeys(row).filter((key) => !liveKeys.has(key));
		await Promise.all(orphaned.map((key) => env.UPLOADS.delete(key).catch(() => undefined)));
	}
	await deleteUpdateRow(row.id);
	audit("update.deletedByAdmin", { id: row.id, status: row.status });
	return json({ ok: true });
}
