import { SELF } from "cloudflare:test";
import { expect, it } from "vite-plus/test";
import {
	combineVerdict,
	heuristicScore,
	moderateImage,
	parseSizeBytes,
	parseVerdict,
	versionsMatch,
	namesMatch,
} from "../src/ai.ts";
import { inspectPackage } from "../src/inspect.ts";
import { buildSmtpMessage } from "../src/mail.ts";

const BASE = "https://example.com";
const ADMIN_TOKEN = "test-admin-token";
const SITE_ORIGIN = "https://happppy-mac.github.io";

function postJson(path: string, body: unknown, headers: Record<string, string> = {}) {
	return SELF.fetch(`${BASE}${path}`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"cf-connecting-ip": "203.0.113.10",
			...headers,
		},
		body: JSON.stringify(body),
	});
}

async function postRegister(body: unknown, headers: Record<string, string> = {}) {
	return await postJson("/v1/auth/register", body, headers);
}

function adminHeaders(extra: Record<string, string> = {}) {
	// Dedicated IP so admin failure throttling tests don't interfere with these calls.
	return { "x-admin-token": ADMIN_TOKEN, "cf-connecting-ip": "203.0.113.30", ...extra };
}

const validMessage = {
	name: "Alice",
	email: "Alice@Example.com",
	subject: "Bug report",
	message: "The app crashes when I click start.\n\nI am on macOS 15.2",
};

it("reports health", async () => {
	const response = await SELF.fetch(`${BASE}/v1/health`);
	expect(response.status).toBe(200);
	const body = (await response.json()) as { ok: boolean; service: string };
	expect(body.ok).toBe(true);
	expect(body.service).toBe("mqa-api");
});

it("rejects invalid contact messages", async () => {
	const noName = await postJson("/v1/contact", { ...validMessage, name: "  " });
	expect(noName.status).toBe(400);
	expect(((await noName.json()) as { error: { code: string } }).error.code).toBe("name_required");

	const badEmail = await postJson("/v1/contact", { ...validMessage, email: "not-an-email" });
	expect(badEmail.status).toBe(400);
	expect(((await badEmail.json()) as { error: { code: string } }).error.code).toBe("email_invalid");

	const shortMessage = await postJson("/v1/contact", { ...validMessage, message: "hi" });
	expect(shortMessage.status).toBe(400);
	expect(((await shortMessage.json()) as { error: { code: string } }).error.code).toBe(
		"message_too_short",
	);

	const badJson = await SELF.fetch(`${BASE}/v1/contact`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: "{not json",
	});
	expect(badJson.status).toBe(400);
	expect(((await badJson.json()) as { error: { code: string } }).error.code).toBe("bad_json");
});

it("stores a contact message and lets the admin manage it", async () => {
	const created = await postJson("/v1/contact", validMessage, {
		"cf-connecting-ip": "203.0.113.11",
	});
	expect(created.status).toBe(201);
	const createdBody = (await created.json()) as { ok: boolean; id: number };
	expect(createdBody.ok).toBe(true);
	expect(createdBody.id).toBeGreaterThan(0);

	// No token / wrong token are rejected.
	const badClient = { "cf-connecting-ip": "203.0.113.35" };
	expect((await SELF.fetch(`${BASE}/v1/admin/messages`, { headers: badClient })).status).toBe(401);
	expect(
		(
			await SELF.fetch(`${BASE}/v1/admin/messages`, {
				headers: { "x-admin-token": "wrong", ...badClient },
			})
		).status,
	).toBe(401);

	const listed = await SELF.fetch(`${BASE}/v1/admin/messages`, { headers: adminHeaders() });
	expect(listed.status).toBe(200);
	const listBody = (await listed.json()) as {
		messages: { id: number; email: string; message: string; status: string }[];
		total: number;
		unread: number;
	};
	expect(listBody.total).toBe(1);
	expect(listBody.unread).toBe(1);
	expect(listBody.messages).toHaveLength(1);
	expect(listBody.messages[0].email).toBe("alice@example.com");
	expect(listBody.messages[0].message).toContain("\n");
	expect(listBody.messages[0].status).toBe("new");

	const marked = await SELF.fetch(`${BASE}/v1/admin/messages/${createdBody.id}/read`, {
		method: "POST",
		headers: adminHeaders(),
	});
	expect(marked.status).toBe(200);

	const overview = await SELF.fetch(`${BASE}/v1/admin/overview`, { headers: adminHeaders() });
	expect(overview.status).toBe(200);
	const overviewBody = (await overview.json()) as { messages: { total: number; unread: number } };
	expect(overviewBody.messages).toEqual({ total: 1, unread: 0 });

	const readOnly = await SELF.fetch(`${BASE}/v1/admin/messages?status=read`, {
		headers: adminHeaders(),
	});
	const readBody = (await readOnly.json()) as { messages: { id: number }[] };
	expect(readBody.messages.map((item) => item.id)).toEqual([createdBody.id]);

	const deleted = await SELF.fetch(`${BASE}/v1/admin/messages/${createdBody.id}`, {
		method: "DELETE",
		headers: adminHeaders(),
	});
	expect(deleted.status).toBe(200);

	const missing = await SELF.fetch(`${BASE}/v1/admin/messages/${createdBody.id}`, {
		method: "DELETE",
		headers: adminHeaders(),
	});
	expect(missing.status).toBe(404);
});

it("honeypot submissions look successful but are dropped", async () => {
	const trapped = await postJson(
		"/v1/contact",
		{ ...validMessage, website: "https://spam.example" },
		{ "cf-connecting-ip": "203.0.113.12" },
	);
	expect(trapped.status).toBe(200);
	expect(((await trapped.json()) as { ok: boolean }).ok).toBe(true);

	const listed = await SELF.fetch(`${BASE}/v1/admin/messages`, { headers: adminHeaders() });
	const body = (await listed.json()) as { total: number };
	expect(body.total).toBe(0);
});

it("rate limits contact messages per IP", async () => {
	const ip = { "cf-connecting-ip": "203.0.113.13" };
	for (let index = 0; index < 5; index += 1) {
		const response = await postJson("/v1/contact", validMessage, ip);
		expect(response.status).toBe(201);
	}
	const limited = await postJson("/v1/contact", validMessage, ip);
	expect(limited.status).toBe(429);
	expect(((await limited.json()) as { error: { code: string } }).error.code).toBe("rate_limited");

	// Another IP is not affected.
	const otherIp = await postJson("/v1/contact", validMessage, {
		"cf-connecting-ip": "198.51.100.7",
	});
	expect(otherIp.status).toBe(201);
});

it("counts downloads per app", async () => {
	const initial = await SELF.fetch(`${BASE}/v1/apps/iym-autoclicker/stats`);
	expect(initial.status).toBe(200);
	expect(((await initial.json()) as { downloads: number }).downloads).toBe(0);

	const first = await postJson("/v1/apps/iym-autoclicker/download", {});
	expect(first.status).toBe(200);
	expect(((await first.json()) as { downloads: number }).downloads).toBe(1);

	const second = await postJson("/v1/apps/iym-autoclicker/download", {});
	expect(((await second.json()) as { downloads: number }).downloads).toBe(2);

	const stats = await SELF.fetch(`${BASE}/v1/apps/iym-autoclicker/stats`);
	expect(((await stats.json()) as { downloads: number }).downloads).toBe(2);

	const all = await SELF.fetch(`${BASE}/v1/apps/stats`);
	const allBody = (await all.json()) as { apps: { slug: string; downloads: number }[] };
	expect(allBody.apps).toEqual([
		{ slug: "iym-autoclicker", downloads: 2, updated_at: expect.any(String) },
	]);

	const invalid = await postJson("/v1/apps/Bad_Slug/download", {});
	expect(invalid.status).toBe(400);
});

it("rate limits download tracking per IP and ignores unknown apps", async () => {
	const ip = { "cf-connecting-ip": "203.0.113.40" };
	for (let index = 0; index < 3; index += 1) {
		const ok = await postJson("/v1/apps/iym-autoclicker/download", {}, ip);
		expect(ok.status).toBe(200);
	}
	const limited = await postJson("/v1/apps/iym-autoclicker/download", {}, ip);
	expect(limited.status).toBe(429);
	expect(((await limited.json()) as { error: { code: string } }).error.code).toBe("rate_limited");

	// Slugs that are not in ALLOWED_APP_SLUGS are refused instead of creating new rows.
	const unknown = await postJson(
		"/v1/apps/focus-notes/download",
		{},
		{ "cf-connecting-ip": "203.0.113.43" },
	);
	expect(unknown.status).toBe(404);
	expect(((await unknown.json()) as { error: { code: string } }).error.code).toBe("app_not_found");

	const unknownStats = await SELF.fetch(`${BASE}/v1/apps/focus-notes/stats`);
	expect(unknownStats.status).toBe(404);
});

it("refuses oversized request bodies without reading them all", async () => {
	const huge = await postJson("/v1/contact", {
		...validMessage,
		message: "x".repeat(40 * 1024),
	});
	expect(huge.status).toBe(413);
	expect(((await huge.json()) as { error: { code: string } }).error.code).toBe("body_too_large");

	// Same limit applies when the body is streamed without a Content-Length header.
	const stream = new ReadableStream({
		start(controller) {
			controller.enqueue(new TextEncoder().encode("{"));
			controller.enqueue(new TextEncoder().encode("x".repeat(40 * 1024)));
			controller.close();
		},
	});
	const streamed = await SELF.fetch(`${BASE}/v1/contact`, {
		method: "POST",
		headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.44" },
		body: stream,
		duplex: "half",
	} as RequestInit);
	expect(streamed.status).toBe(413);
});

it("throttles repeated wrong admin tokens per IP", async () => {
	const ip = { "cf-connecting-ip": "203.0.113.41" };
	for (let index = 0; index < 3; index += 1) {
		const wrong = await SELF.fetch(`${BASE}/v1/admin/overview`, {
			headers: { "x-admin-token": "wrong", ...ip },
		});
		expect(wrong.status).toBe(401);
	}

	// Even the correct token is refused until the window expires.
	const blocked = await SELF.fetch(`${BASE}/v1/admin/overview`, {
		headers: { "x-admin-token": ADMIN_TOKEN, ...ip },
	});
	expect(blocked.status).toBe(429);
	expect(((await blocked.json()) as { error: { code: string } }).error.code).toBe(
		"too_many_attempts",
	);

	// Another IP is not affected.
	const otherIp = await SELF.fetch(`${BASE}/v1/admin/overview`, {
		headers: adminHeaders({ "cf-connecting-ip": "203.0.113.42" }),
	});
	expect(otherIp.status).toBe(200);
});

it("handles CORS for the site origin and local development", async () => {
	const preflight = await SELF.fetch(`${BASE}/v1/contact`, {
		method: "OPTIONS",
		headers: { origin: SITE_ORIGIN, "access-control-request-method": "POST" },
	});
	expect(preflight.status).toBe(204);
	expect(preflight.headers.get("access-control-allow-origin")).toBe(SITE_ORIGIN);

	const fromSite = await postJson("/v1/contact", validMessage, {
		origin: SITE_ORIGIN,
		"cf-connecting-ip": "203.0.113.15",
	});
	expect(fromSite.status).toBe(201);
	expect(fromSite.headers.get("access-control-allow-origin")).toBe(SITE_ORIGIN);

	const fromLocal = await postJson("/v1/contact", validMessage, {
		origin: "http://localhost:8000",
		"cf-connecting-ip": "198.51.100.20",
	});
	expect(fromLocal.status).toBe(201);
	expect(fromLocal.headers.get("access-control-allow-origin")).toBe("http://localhost:8000");

	const fromEvil = await postJson("/v1/contact", validMessage, {
		origin: "https://evil.example",
		"cf-connecting-ip": "198.51.100.21",
	});
	expect(fromEvil.status).toBe(403);
	expect(fromEvil.headers.get("access-control-allow-origin")).toBeNull();
	expect(((await fromEvil.json()) as { error: { code: string } }).error.code).toBe(
		"origin_not_allowed",
	);
});

it("returns 404 for unknown endpoints and reports admin config problems", async () => {
	const missing = await SELF.fetch(`${BASE}/v1/nope`);
	expect(missing.status).toBe(404);

	const unauthorized = await SELF.fetch(`${BASE}/v1/admin/overview`, {
		headers: { "cf-connecting-ip": "203.0.113.36" },
	});
	expect(unauthorized.status).toBe(401);
});

type AuthResponse = {
	user: { id: number; name: string; email: string; createdAt: string };
	token: string;
	expiresAt: string;
};

it("validates registration, creates an account and returns the session user", async () => {
	const ip = { "cf-connecting-ip": "203.0.113.60" };
	const base = { name: "Alice", email: "Alice@Example.com", password: "supersecret1" };

	const badEmail = await postRegister({ ...base, email: "nope" }, ip);
	expect(badEmail.status).toBe(400);
	expect(await errorCode(badEmail)).toBe("email_invalid");

	const shortPassword = await postRegister({ ...base, password: "short" }, ip);
	expect(shortPassword.status).toBe(400);
	expect(await errorCode(shortPassword)).toBe("password_too_short");

	const created = await postRegister(base, ip);
	expect(created.status).toBe(201);
	const account = (await created.json()) as AuthResponse & { user: Record<string, unknown> };
	expect(account.user.email).toBe("alice@example.com");
	expect(account.user.name).toBe("Alice");
	expect(account.user).not.toHaveProperty("password_hash");
	expect(account.token.length).toBeGreaterThan(30);

	// /v1/auth/me requires a valid bearer token.
	const noToken = await SELF.fetch(`${BASE}/v1/auth/me`);
	expect(noToken.status).toBe(401);
	expect(await errorCode(noToken)).toBe("auth_required");

	const badToken = await SELF.fetch(`${BASE}/v1/auth/me`, {
		headers: { authorization: "Bearer not-a-real-token-but-long-enough-123456" },
	});
	expect(badToken.status).toBe(401);
	expect(await errorCode(badToken)).toBe("invalid_token");

	const me = await SELF.fetch(`${BASE}/v1/auth/me`, {
		headers: { authorization: `Bearer ${account.token}` },
	});
	expect(me.status).toBe(200);
	const meBody = (await me.json()) as { user: { email: string; name: string } };
	expect(meBody.user).toMatchObject({ email: "alice@example.com", name: "Alice" });

	// Duplicate email (any case) is refused.
	const duplicate = await postRegister(
		{ ...base, email: "ALICE@example.com" },
		{ "cf-connecting-ip": "203.0.113.61" },
	);
	expect(duplicate.status).toBe(409);
	expect(await errorCode(duplicate)).toBe("email_taken");

	// Admin can see the account.
	const users = await SELF.fetch(`${BASE}/v1/admin/users`, { headers: adminHeaders() });
	expect(users.status).toBe(200);
	const usersBody = (await users.json()) as {
		users: { email: string; name: string }[];
		total: number;
	};
	expect(usersBody.users.some((user) => user.email === "alice@example.com")).toBe(true);
	expect(usersBody.users[0]).not.toHaveProperty("password_hash");

	const overview = await SELF.fetch(`${BASE}/v1/admin/overview`, { headers: adminHeaders() });
	const overviewBody = (await overview.json()) as { users: { total: number } };
	expect(overviewBody.users.total).toBe(usersBody.total);
});

it("logs in, rejects wrong passwords and throttles repeated failures", async () => {
	const registered = await postRegister(
		{ name: "Bob", email: "bob@example.com", password: "bobpassword1" },
		{ "cf-connecting-ip": "203.0.113.62" },
	);
	expect(registered.status).toBe(201);

	const unknown = await postJson(
		"/v1/auth/login",
		{ email: "nobody@example.com", password: "whatever123" },
		{ "cf-connecting-ip": "203.0.113.65" },
	);
	expect(unknown.status).toBe(401);
	expect(await errorCode(unknown)).toBe("invalid_credentials");

	const wrongIp = { "cf-connecting-ip": "203.0.113.63" };
	for (let index = 0; index < 3; index += 1) {
		const wrong = await postJson(
			"/v1/auth/login",
			{ email: "bob@example.com", password: "wrong-password" },
			wrongIp,
		);
		expect(wrong.status).toBe(401);
	}

	// After three failures from this IP, even the right password is blocked.
	const blocked = await postJson(
		"/v1/auth/login",
		{ email: "bob@example.com", password: "bobpassword1" },
		wrongIp,
	);
	expect(blocked.status).toBe(429);
	expect(await errorCode(blocked)).toBe("too_many_attempts");

	// A different IP can still sign in; email is case-insensitive.
	const ok = await postJson(
		"/v1/auth/login",
		{ email: "BOB@example.com", password: "bobpassword1" },
		{ "cf-connecting-ip": "203.0.113.64" },
	);
	expect(ok.status).toBe(200);
	const body = (await ok.json()) as AuthResponse;
	expect(body.user.email).toBe("bob@example.com");
	expect(body.token.length).toBeGreaterThan(30);
});

it("logs out and invalidates the session token", async () => {
	const registered = await postRegister(
		{ name: "Cara", email: "cara@example.com", password: "carapassword1" },
		{ "cf-connecting-ip": "203.0.113.66" },
	);
	expect(registered.status).toBe(201);
	const { token } = (await registered.json()) as AuthResponse;

	const logout = await SELF.fetch(`${BASE}/v1/auth/logout`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}` },
	});
	expect(logout.status).toBe(200);

	const me = await SELF.fetch(`${BASE}/v1/auth/me`, {
		headers: { authorization: `Bearer ${token}` },
	});
	expect(me.status).toBe(401);
	expect(await errorCode(me)).toBe("invalid_token");
});

it("rate limits registration per IP", async () => {
	const ip = { "cf-connecting-ip": "203.0.113.67" };
	for (let index = 0; index < 3; index += 1) {
		const created = await postRegister(
			{ name: `User ${index}`, email: `signup${index}@example.com`, password: "password123" },
			ip,
		);
		expect(created.status).toBe(201);
	}
	const limited = await postRegister(
		{ name: "User 4", email: "signup4@example.com", password: "password123" },
		ip,
	);
	expect(limited.status).toBe(429);
	expect(await errorCode(limited)).toBe("rate_limited");
});

it("lets a signed-in user rename themselves, change password and delete the account", async () => {
	const registered = await postRegister(
		{ name: "Dana", email: "dana@example.com", password: "danapassword1" },
		{ "cf-connecting-ip": "203.0.113.70" },
	);
	expect(registered.status).toBe(201);
	const { token } = (await registered.json()) as AuthResponse;
	const authHeader = { authorization: `Bearer ${token}` };

	// Rename
	const emptyName = await SELF.fetch(`${BASE}/v1/auth/me`, {
		method: "PATCH",
		headers: { ...authHeader, "content-type": "application/json" },
		body: JSON.stringify({ name: "   " }),
	});
	expect(emptyName.status).toBe(400);

	const rename = await SELF.fetch(`${BASE}/v1/auth/me`, {
		method: "PATCH",
		headers: { ...authHeader, "content-type": "application/json" },
		body: JSON.stringify({ name: "Dana Updated" }),
	});
	expect(rename.status).toBe(200);
	expect(((await rename.json()) as { user: { name: string } }).user.name).toBe("Dana Updated");

	// Second device signs in too
	const otherLogin = await postJson(
		"/v1/auth/login",
		{ email: "dana@example.com", password: "danapassword1" },
		{ "cf-connecting-ip": "203.0.113.71" },
	);
	expect(otherLogin.status).toBe(200);
	const otherToken = ((await otherLogin.json()) as AuthResponse).token;

	// Change password: wrong current password is refused
	const pwIp = { "cf-connecting-ip": "203.0.113.72" };
	const wrong = await postJson(
		"/v1/auth/change-password",
		{ currentPassword: "not-the-password", newPassword: "newpassword123" },
		{ ...pwIp, ...authHeader },
	);
	expect(wrong.status).toBe(401);
	expect(await errorCode(wrong)).toBe("invalid_credentials");

	// Change password: success keeps the current session, signs out the other device
	const changed = await postJson(
		"/v1/auth/change-password",
		{ currentPassword: "danapassword1", newPassword: "newpassword123" },
		{ ...pwIp, ...authHeader },
	);
	expect(changed.status).toBe(200);

	const me = await SELF.fetch(`${BASE}/v1/auth/me`, { headers: authHeader });
	expect(me.status).toBe(200);
	expect(((await me.json()) as { user: { name: string } }).user.name).toBe("Dana Updated");

	const otherMe = await SELF.fetch(`${BASE}/v1/auth/me`, {
		headers: { authorization: `Bearer ${otherToken}` },
	});
	expect(otherMe.status).toBe(401);

	const oldLogin = await postJson(
		"/v1/auth/login",
		{ email: "dana@example.com", password: "danapassword1" },
		{ "cf-connecting-ip": "203.0.113.73" },
	);
	expect(oldLogin.status).toBe(401);
	const newLogin = await postJson(
		"/v1/auth/login",
		{ email: "dana@example.com", password: "newpassword123" },
		{ "cf-connecting-ip": "203.0.113.74" },
	);
	expect(newLogin.status).toBe(200);
	const newToken = ((await newLogin.json()) as AuthResponse).token;

	// Delete account: wrong password refused, right password removes user and sessions
	const badDelete = await SELF.fetch(`${BASE}/v1/auth/me`, {
		method: "DELETE",
		headers: { ...authHeader, "content-type": "application/json" },
		body: JSON.stringify({ password: "wrong-password" }),
	});
	expect(badDelete.status).toBe(401);

	const deleted = await SELF.fetch(`${BASE}/v1/auth/me`, {
		method: "DELETE",
		headers: {
			authorization: `Bearer ${newToken}`,
			"content-type": "application/json",
			"cf-connecting-ip": "203.0.113.75",
		},
		body: JSON.stringify({ password: "newpassword123" }),
	});
	expect(deleted.status).toBe(200);

	const gone = await SELF.fetch(`${BASE}/v1/auth/me`, {
		headers: { authorization: `Bearer ${newToken}` },
	});
	expect(gone.status).toBe(401);
	const loginGone = await postJson(
		"/v1/auth/login",
		{ email: "dana@example.com", password: "newpassword123" },
		{ "cf-connecting-ip": "203.0.113.76" },
	);
	expect(loginGone.status).toBe(401);
});

it("signs out other devices while keeping the current session", async () => {
	const registered = await postRegister(
		{ name: "Evan", email: "evan@example.com", password: "evanpassword1" },
		{ "cf-connecting-ip": "203.0.113.80" },
	);
	expect(registered.status).toBe(201);
	const { token } = (await registered.json()) as AuthResponse;

	const second = await postJson(
		"/v1/auth/login",
		{ email: "evan@example.com", password: "evanpassword1" },
		{ "cf-connecting-ip": "203.0.113.81" },
	);
	expect(second.status).toBe(200);
	const secondToken = ((await second.json()) as AuthResponse).token;

	// Requires auth
	expect((await SELF.fetch(`${BASE}/v1/auth/logout-others`, { method: "POST" })).status).toBe(401);

	const res = await SELF.fetch(`${BASE}/v1/auth/logout-others`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}` },
	});
	expect(res.status).toBe(200);

	// Current session still works, the other one is gone
	const mine = await SELF.fetch(`${BASE}/v1/auth/me`, {
		headers: { authorization: `Bearer ${token}` },
	});
	expect(mine.status).toBe(200);
	const other = await SELF.fetch(`${BASE}/v1/auth/me`, {
		headers: { authorization: `Bearer ${secondToken}` },
	});
	expect(other.status).toBe(401);
});

it("lets users rate and review an app, and lets the admin moderate", async () => {
	const regA = await postRegister(
		{ name: "Rita", email: "rita@example.com", password: "ritapassword1" },
		{ "cf-connecting-ip": "203.0.113.90" },
	);
	expect(regA.status).toBe(201);
	const tokenA = ((await regA.json()) as AuthResponse).token;

	const invalidRating = await postJson(
		"/v1/apps/iym-autoclicker/reviews",
		{ rating: 0, comment: "nope" },
		{ authorization: `Bearer ${tokenA}`, "cf-connecting-ip": "203.0.113.90" },
	);
	expect(invalidRating.status).toBe(400);
	expect(await errorCode(invalidRating)).toBe("rating_invalid");

	const anonymous = await postJson(
		"/v1/apps/iym-autoclicker/reviews",
		{ rating: 5, comment: "Great" },
		{ "cf-connecting-ip": "203.0.113.90" },
	);
	expect(anonymous.status).toBe(401);

	const unknownApp = await postJson(
		"/v1/apps/focus-notes/reviews",
		{ rating: 5 },
		{ authorization: `Bearer ${tokenA}` },
	);
	expect(unknownApp.status).toBe(404);

	const created = await postJson(
		"/v1/apps/iym-autoclicker/reviews",
		{ rating: 5, comment: "Super lightweight!" },
		{ authorization: `Bearer ${tokenA}`, "cf-connecting-ip": "203.0.113.90" },
	);
	expect(created.status).toBe(201);
	const createdBody = (await created.json()) as {
		created: boolean;
		summary: { average: number; count: number };
	};
	expect(createdBody.created).toBe(true);
	expect(createdBody.summary).toMatchObject({ average: 5, count: 1 });

	// Editing replaces the existing review instead of adding another one
	const edited = await postJson(
		"/v1/apps/iym-autoclicker/reviews",
		{ rating: 3, comment: "Changed my mind" },
		{ authorization: `Bearer ${tokenA}`, "cf-connecting-ip": "203.0.113.90" },
	);
	expect(edited.status).toBe(200);
	expect(((await edited.json()) as { created: boolean }).created).toBe(false);

	const regB = await postRegister(
		{ name: "Sam", email: "sam.review@example.com", password: "sampassword1" },
		{ "cf-connecting-ip": "203.0.113.91" },
	);
	const tokenB = ((await regB.json()) as AuthResponse).token;
	const second = await postJson(
		"/v1/apps/iym-autoclicker/reviews",
		{ rating: 4, comment: "Works well" },
		{ authorization: `Bearer ${tokenB}`, "cf-connecting-ip": "203.0.113.91" },
	);
	expect(second.status).toBe(201);

	const list = await SELF.fetch(`${BASE}/v1/apps/iym-autoclicker/reviews`, {
		headers: { authorization: `Bearer ${tokenA}` },
	});
	expect(list.status).toBe(200);
	const listBody = (await list.json()) as {
		summary: { average: number; count: number; stars: Record<string, number> };
		reviews: { rating: number; userName: string }[];
		mine: { rating: number } | null;
	};
	expect(listBody.summary.count).toBe(2);
	expect(listBody.summary.average).toBe(3.5);
	expect(listBody.summary.stars["3"]).toBe(1);
	expect(listBody.summary.stars["4"]).toBe(1);
	expect(listBody.mine?.rating).toBe(3);

	// Own review can be deleted
	const removed = await SELF.fetch(`${BASE}/v1/apps/iym-autoclicker/reviews/me`, {
		method: "DELETE",
		headers: { authorization: `Bearer ${tokenA}` },
	});
	expect(removed.status).toBe(200);
	expect(((await removed.json()) as { removed: boolean }).removed).toBe(true);

	// Admin sees and can delete remaining review
	const adminList = await SELF.fetch(`${BASE}/v1/admin/reviews`, { headers: adminHeaders() });
	expect(adminList.status).toBe(200);
	const adminBody = (await adminList.json()) as { reviews: { id: number }[]; total: number };
	expect(adminBody.total).toBe(1);
	const reviewId = adminBody.reviews[0].id;
	const adminDelete = await SELF.fetch(`${BASE}/v1/admin/reviews/${reviewId}`, {
		method: "DELETE",
		headers: adminHeaders(),
	});
	expect(adminDelete.status).toBe(200);
});

it("resets a forgotten password and verifies an email address", async () => {
	const ip = { "cf-connecting-ip": "203.0.113.100" };
	const registered = await postRegister(
		{ name: "Remy", email: "remy@example.com", password: "remypassword1" },
		ip,
	);
	expect(registered.status).toBe(201);
	const firstToken = ((await registered.json()) as AuthResponse).token;

	// Unknown email still answers ok, without a dev link
	const unknown = await postJson(
		"/v1/auth/forgot",
		{ email: "nobody-here@example.com" },
		{ "cf-connecting-ip": "203.0.113.101" },
	);
	expect(unknown.status).toBe(200);
	expect(((await unknown.json()) as { devLink?: string }).devLink).toBeUndefined();

	const forgot = await postJson("/v1/auth/forgot", { email: "remy@example.com" }, ip);
	expect(forgot.status).toBe(200);
	const devLink = ((await forgot.json()) as { devLink?: string }).devLink;
	expect(devLink).toContain("?reset=");
	const resetToken = new URL(devLink as string).searchParams.get("reset") as string;

	const tooShort = await postJson(
		"/v1/auth/reset-password",
		{ token: resetToken, newPassword: "short" },
		ip,
	);
	expect(tooShort.status).toBe(400);

	const reset = await postJson(
		"/v1/auth/reset-password",
		{ token: resetToken, newPassword: "newremypass1" },
		ip,
	);
	expect(reset.status).toBe(200);

	// Token is single use; all old sessions are revoked; old password no longer works
	const reused = await postJson(
		"/v1/auth/reset-password",
		{ token: resetToken, newPassword: "anotherpass123" },
		ip,
	);
	expect(reused.status).toBe(400);
	expect(
		(
			await SELF.fetch(`${BASE}/v1/auth/me`, {
				headers: { authorization: `Bearer ${firstToken}` },
			})
		).status,
	).toBe(401);
	const oldLogin = await postJson(
		"/v1/auth/login",
		{ email: "remy@example.com", password: "remypassword1" },
		{ "cf-connecting-ip": "203.0.113.102" },
	);
	expect(oldLogin.status).toBe(401);
	const newLogin = await postJson(
		"/v1/auth/login",
		{ email: "remy@example.com", password: "newremypass1" },
		{ "cf-connecting-ip": "203.0.113.103" },
	);
	expect(newLogin.status).toBe(200);
	const loginBody = (await newLogin.json()) as AuthResponse;
	// Resetting the password also marks the email as verified
	expect(loginBody.user).toMatchObject({ emailVerified: true });

	// Email verification flow for a fresh account
	const registered2 = await postRegister(
		{ name: "Vera", email: "vera@example.com", password: "verapassword1" },
		{ "cf-connecting-ip": "203.0.113.104" },
	);
	const token2 = ((await registered2.json()) as AuthResponse).token;
	const auth2 = { authorization: `Bearer ${token2}` };

	const meBefore = await SELF.fetch(`${BASE}/v1/auth/me`, { headers: auth2 });
	expect(((await meBefore.json()) as { user: { emailVerified: boolean } }).user.emailVerified).toBe(
		false,
	);

	const sent = await postJson(
		"/v1/auth/verify-email/send",
		{},
		{ ...auth2, "cf-connecting-ip": "203.0.113.104" },
	);
	expect(sent.status).toBe(200);
	const verifyLink = ((await sent.json()) as { devLink?: string }).devLink;
	expect(verifyLink).toContain("?verify=");
	const verifyToken = new URL(verifyLink as string).searchParams.get("verify") as string;

	const verified = await postJson("/v1/auth/verify-email", { token: verifyToken }, ip);
	expect(verified.status).toBe(200);

	const meAfter = await SELF.fetch(`${BASE}/v1/auth/me`, { headers: auth2 });
	expect(((await meAfter.json()) as { user: { emailVerified: boolean } }).user.emailVerified).toBe(
		true,
	);
	const again = await postJson(
		"/v1/auth/verify-email/send",
		{},
		{ ...auth2, "cf-connecting-ip": "203.0.113.104" },
	);
	expect(again.status).toBe(400);
	expect(await errorCode(again)).toBe("already_verified");
});

it("collects newsletter subscribers and reports site stats and page views", async () => {
	const invalid = await postJson(
		"/v1/subscribe",
		{ email: "not-an-email" },
		{ "cf-connecting-ip": "203.0.113.110" },
	);
	expect(invalid.status).toBe(400);

	const first = await postJson(
		"/v1/subscribe",
		{ email: "Fan@Example.com", source: "software" },
		{ "cf-connecting-ip": "203.0.113.110" },
	);
	expect(first.status).toBe(200);
	expect(((await first.json()) as { alreadySubscribed: boolean }).alreadySubscribed).toBe(false);

	const again = await postJson(
		"/v1/subscribe",
		{ email: "fan@example.com" },
		{ "cf-connecting-ip": "203.0.113.111" },
	);
	expect(((await again.json()) as { alreadySubscribed: boolean }).alreadySubscribed).toBe(true);

	const subs = await SELF.fetch(`${BASE}/v1/admin/subscribers`, { headers: adminHeaders() });
	expect(subs.status).toBe(200);
	const subsBody = (await subs.json()) as {
		subscribers: { email: string }[];
		total: number;
	};
	expect(subsBody.subscribers.some((item) => item.email === "fan@example.com")).toBe(true);

	expect((await SELF.fetch(`${BASE}/v1/admin/subscribers`)).status).toBe(401);

	// Public stats
	const stats = await SELF.fetch(`${BASE}/v1/stats`);
	expect(stats.status).toBe(200);
	const statsBody = (await stats.json()) as { downloads: number; users: number; apps: number };
	expect(statsBody.users).toBeGreaterThan(0);
	expect(statsBody.apps).toBeGreaterThanOrEqual(1);

	// Weekly download stats
	const download = await postJson(
		"/v1/apps/iym-autoclicker/download",
		{},
		{ "cf-connecting-ip": "203.0.113.112" },
	);
	expect(download.status).toBe(200);
	const weekly = await SELF.fetch(`${BASE}/v1/apps/stats?period=week`);
	expect(weekly.status).toBe(200);
	const weeklyBody = (await weekly.json()) as {
		period: string;
		apps: { slug: string; downloads: number }[];
	};
	expect(weeklyBody.period).toBe("week");
	expect(
		weeklyBody.apps.find((app) => app.slug === "iym-autoclicker")?.downloads,
	).toBeGreaterThanOrEqual(1);

	// Page views
	const view = await postJson(
		"/v1/analytics/view",
		{ path: "software" },
		{ "cf-connecting-ip": "203.0.113.113" },
	);
	expect(view.status).toBe(200);
	const badPath = await postJson(
		"/v1/analytics/view",
		{ path: "../../etc/passwd" },
		{ "cf-connecting-ip": "203.0.113.114" },
	);
	expect(badPath.status).toBe(200);

	const overview = await SELF.fetch(`${BASE}/v1/admin/overview`, { headers: adminHeaders() });
	const overviewBody = (await overview.json()) as {
		reviews: { total: number };
		subscribers: { total: number };
		views: { today: number; week: { day: string; count: number }[] };
	};
	expect(overviewBody.views.today).toBeGreaterThanOrEqual(2);
	expect(overviewBody.views.week).toHaveLength(7);
	expect(overviewBody.subscribers.total).toBeGreaterThanOrEqual(1);
	expect(overviewBody.reviews.total).toBeGreaterThanOrEqual(0);
});

it("reports auth providers and refuses GitHub login until configured", async () => {
	const providers = await SELF.fetch(`${BASE}/v1/auth/providers`);
	expect(providers.status).toBe(200);
	expect(await providers.json()).toEqual({ github: false });

	const start = await SELF.fetch(`${BASE}/v1/auth/github/start`, { redirect: "manual" });
	expect(start.status).toBe(503);
	expect(await errorCode(start)).toBe("github_not_configured");
});

it("tracks unique visitors and traffic sources, broadcasts to subscribers and exports a backup", async () => {
	// Two page views from the same IP + UA count as one unique visitor
	const viewHeaders = {
		"cf-connecting-ip": "203.0.113.120",
		"user-agent": "MQA-Test-Browser/1.0",
		origin: SITE_ORIGIN,
	};
	expect(
		(await postJson("/v1/analytics/view", { path: "software", source: "github" }, viewHeaders))
			.status,
	).toBe(200);
	expect(
		(await postJson("/v1/analytics/view", { path: "index", source: "direct" }, viewHeaders)).status,
	).toBe(200);

	const overview = await SELF.fetch(`${BASE}/v1/admin/overview`, { headers: adminHeaders() });
	expect(overview.status).toBe(200);
	const body = (await overview.json()) as {
		views: {
			today: number;
			visitorsToday: number;
			week: { day: string; count: number }[];
			sources: { source: string; count: number }[];
		};
	};
	expect(body.views.today).toBeGreaterThanOrEqual(2);
	expect(body.views.visitorsToday).toBeGreaterThanOrEqual(1);
	expect(body.views.sources.some((item) => item.source === "github")).toBe(true);
	expect(body.views.sources.some((item) => item.source === "direct")).toBe(true);

	// Subscribe a recipient, then broadcast an announcement (dev mode pretends to send)
	const sub = await postJson(
		"/v1/subscribe",
		{ email: "broadcast@example.com" },
		{ "cf-connecting-ip": "203.0.113.121" },
	);
	expect(sub.status).toBe(200);

	expect(
		(
			await postJson(
				"/v1/admin/broadcast",
				{ subject: "New app", message: "Hello everyone!" },
				{ "cf-connecting-ip": "203.0.113.122" },
			)
		).status,
	).toBe(401);

	const noSubject = await postJson(
		"/v1/admin/broadcast",
		{ subject: "", message: "Hello everyone!" },
		{ ...adminHeaders() },
	);
	expect(noSubject.status).toBe(400);

	const sent = await postJson(
		"/v1/admin/broadcast",
		{ subject: "New app released", message: "Check out the new tool on MQA MacLite." },
		{ ...adminHeaders() },
	);
	expect(sent.status).toBe(200);
	const sentBody = (await sent.json()) as { total: number; sent: number; failed: number };
	expect(sentBody.total).toBeGreaterThanOrEqual(1);
	expect(sentBody.sent).toBe(sentBody.total);
	expect(sentBody.failed).toBe(0);

	// Backup export requires admin and contains the important tables
	expect((await SELF.fetch(`${BASE}/v1/admin/backup`)).status).toBe(401);
	const backup = await SELF.fetch(`${BASE}/v1/admin/backup`, { headers: adminHeaders() });
	expect(backup.status).toBe(200);
	const backupBody = (await backup.json()) as {
		exportedAt: string;
		tables: Record<string, unknown[]>;
	};
	expect(typeof backupBody.exportedAt).toBe("string");
	expect(Array.isArray(backupBody.tables.users)).toBe(true);
	expect(Array.isArray(backupBody.tables.messages)).toBe(true);
	expect(Array.isArray(backupBody.tables.reviews)).toBe(true);
	expect(Array.isArray(backupBody.tables.subscribers)).toBe(true);
	expect(
		backupBody.tables.subscribers.some(
			(row) => (row as { email: string }).email === "broadcast@example.com",
		),
	).toBe(true);
});

const PNG_1X1 = Uint8Array.from(
	atob(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	),
	(ch) => ch.charCodeAt(0),
);

function submissionForm(overrides: Record<string, string | File | File[]> = {}): FormData {
	const defaults: Record<string, string | File | File[]> = {
		name: "Focus Notes",
		tagline: "Tiny notes that live in your menu bar",
		category: "Productivity",
		version: "1.0.0",
		min_macos: "macOS 13+",
		description: "Focus Notes is a lightweight menu bar app for quick notes and todos on macOS.",
		icon: new File([PNG_1X1], "icon.png", { type: "image/png" }),
		screenshots: [new File([PNG_1X1], "shot1.png", { type: "image/png" })],
	};
	const merged = { ...defaults, ...overrides };
	const form = new FormData();
	for (const [key, value] of Object.entries(merged)) {
		if (value === "") continue;
		if (Array.isArray(value)) {
			for (const file of value) form.append(key, file);
		} else {
			form.append(key, value);
		}
	}
	return form;
}

function fakeZip(name = "focus-notes.zip"): File {
	const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8]);
	return new File([bytes], name, { type: "application/zip" });
}

it("lets signed-in users submit an app, serves uploaded files and lists it after approval", async () => {
	const reg = await postRegister(
		{ name: "Sam", email: "sam@example.com", password: "samspassword1" },
		{ "cf-connecting-ip": "203.0.113.140" },
	);
	expect(reg.status).toBe(201);
	const token = ((await reg.json()) as AuthResponse).token;

	expect((await SELF.fetch(`${BASE}/v1/submissions/mine`)).status).toBe(401);
	const unauthForm = new FormData();
	unauthForm.append("name", "Nope");
	expect(
		(await SELF.fetch(`${BASE}/v1/submissions`, { method: "POST", body: unauthForm })).status,
	).toBe(401);

	// Validation errors.
	const badDesc = submissionForm({
		description: "too short",
		download_url: "https://github.com/mqa-test/apps/releases/download/v1/a.zip",
	});
	badDesc.delete("icon");
	badDesc.delete("screenshots");
	const badDescRes = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}` },
		body: badDesc,
	});
	expect(badDescRes.status).toBe(400);
	expect(await errorCode(badDescRes)).toBe("description_too_short");

	const badIcon = submissionForm({
		icon: new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])], "icon.png", {
			type: "image/png",
		}),
		download_url: "https://github.com/mqa-test/apps/releases/download/v1/a.zip",
	});
	badIcon.delete("screenshots");
	const badIconRes = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}` },
		body: badIcon,
	});
	expect(badIconRes.status).toBe(400);
	expect(await errorCode(badIconRes)).toBe("icon_invalid");

	const badPkg = submissionForm({
		package: new File(["hello"], "notes.txt", { type: "text/plain" }),
	});
	const badPkgRes = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}` },
		body: badPkg,
	});
	expect(badPkgRes.status).toBe(400);
	expect(await errorCode(badPkgRes)).toBe("package_invalid");

	const noDownload = submissionForm();
	const noDownloadRes = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}` },
		body: noDownload,
	});
	expect(noDownloadRes.status).toBe(400);
	expect(await errorCode(noDownloadRes)).toBe("download_required");

	// Valid submission with icon, screenshot and package.
	const created = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}`, "cf-connecting-ip": "203.0.113.140" },
		body: submissionForm({ package: fakeZip() }),
	});
	expect(created.status).toBe(201);
	const createdBody = (await created.json()) as {
		submission: {
			id: number;
			slug: string;
			status: string;
			size: string;
			icon: string | null;
			screenshots: string[];
			file: string | null;
			hasFile: boolean;
			aiDecision: string | null;
		};
	};
	const sub = createdBody.submission;
	expect(sub.status).toBe("pending");
	expect(sub.slug).toBe("focus-notes");
	expect(sub.size).toBe("12 B");
	expect(sub.aiDecision).toBeNull();
	// Files of a pending submission are private: no URLs are exposed to the submitter.
	expect(sub.icon).toBeNull();
	expect(sub.screenshots).toEqual([]);
	expect(sub.file).toBeNull();
	expect(sub.hasFile).toBe(true);

	// The admin can see the file URLs and fetch them with the admin token.
	const pendingQueue = (await (
		await SELF.fetch(`${BASE}/v1/admin/submissions?status=pending`, { headers: adminHeaders() })
	).json()) as {
		submissions: { id: number; icon: string; screenshots: string[]; file: string }[];
	};
	const adminRow = pendingQueue.submissions.find((item) => item.id === sub.id);
	expect(adminRow?.icon).toContain("/v1/files/submissions/");
	expect(adminRow?.screenshots).toHaveLength(1);
	expect(adminRow?.file).toContain(".zip");
	const privateIcon = adminRow?.icon ?? "";
	const privateFile = adminRow?.file ?? "";

	// Pending files are not publicly readable (404), even with the URL.
	expect((await SELF.fetch(privateIcon)).status).toBe(404);
	expect(
		(
			await SELF.fetch(privateIcon, {
				headers: { "x-admin-token": "wrong", "cf-connecting-ip": "203.0.113.142" },
			})
		).status,
	).toBe(404);
	// Malformed keys are rejected.
	expect((await SELF.fetch(`${BASE}/v1/files/submissions/1/..%2Fsecret`)).status).toBe(404);

	// With the admin token they are served with safe headers and no-store caching.
	const iconRes = await SELF.fetch(privateIcon, { headers: adminHeaders() });
	expect(iconRes.status).toBe(200);
	expect(iconRes.headers.get("content-type")).toBe("image/png");
	expect(iconRes.headers.get("x-content-type-options")).toBe("nosniff");
	expect(iconRes.headers.get("cache-control")).toBe("private, no-store");
	const pkgRes = await SELF.fetch(privateFile, { headers: adminHeaders() });
	expect(pkgRes.status).toBe(200);
	expect(pkgRes.headers.get("content-disposition")).toContain("attachment");
	expect(new URL(privateFile).pathname).toContain(".zip");

	// Plain HTTP download links are rejected; only https is accepted.
	const httpLink = submissionForm({
		download_url: "http://example.com/app.zip",
		icon: "",
		screenshots: [],
	});
	const httpLinkRes = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}`, "cf-connecting-ip": "203.0.113.140" },
		body: httpLink,
	});
	expect(httpLinkRes.status).toBe(400);
	expect(await errorCode(httpLinkRes)).toBe("download_url_invalid");

	// Pending submissions are private: not in the public list and not a known app yet.
	const communityBefore = (await (await SELF.fetch(`${BASE}/v1/apps/community`)).json()) as {
		apps: { slug: string }[];
	};
	expect(communityBefore.apps.some((app) => app.slug === "focus-notes")).toBe(false);
	expect((await SELF.fetch(`${BASE}/v1/apps/focus-notes/stats`)).status).toBe(404);

	const mine = (await (
		await SELF.fetch(`${BASE}/v1/submissions/mine`, {
			headers: { authorization: `Bearer ${token}` },
		})
	).json()) as { submissions: { id: number; status: string }[] };
	expect(mine.submissions.some((item) => item.id === sub.id && item.status === "pending")).toBe(
		true,
	);

	// Admin queue requires the admin token.
	expect(
		(
			await SELF.fetch(`${BASE}/v1/admin/submissions`, {
				headers: { "cf-connecting-ip": "203.0.113.143" },
			})
		).status,
	).toBe(401);
	const queue = await SELF.fetch(`${BASE}/v1/admin/submissions?status=pending`, {
		headers: adminHeaders(),
	});
	expect(queue.status).toBe(200);
	const queueBody = (await queue.json()) as {
		submissions: { id: number; userEmail: string; name: string }[];
		counts: { pending: number; total: number };
	};
	expect(
		queueBody.submissions.some(
			(item) => item.id === sub.id && item.userEmail === "sam@example.com",
		),
	).toBe(true);
	expect(queueBody.counts.pending).toBeGreaterThanOrEqual(1);

	// Approve -> app becomes public and joins stats/reviews.
	const approved = await SELF.fetch(`${BASE}/v1/admin/submissions/${sub.id}/approve`, {
		method: "POST",
		headers: adminHeaders(),
	});
	expect(approved.status).toBe(200);
	const communityAfter = (await (await SELF.fetch(`${BASE}/v1/apps/community`)).json()) as {
		apps: { slug: string; name: string; icon: string; file: string; community: boolean }[];
	};
	const listed = communityAfter.apps.find((app) => app.slug === "focus-notes");
	expect(listed?.name).toBe("Focus Notes");
	expect(listed?.community).toBe(true);
	expect(listed?.icon).toContain("/v1/files/");

	// Once approved, the icon becomes public with cache + nosniff headers.
	const publicIcon = await SELF.fetch(listed?.icon ?? "");
	expect(publicIcon.status).toBe(200);
	expect(publicIcon.headers.get("x-content-type-options")).toBe("nosniff");
	expect(publicIcon.headers.get("cache-control")).toBe("public, max-age=3600");

	const dl = await postJson(
		"/v1/apps/focus-notes/download",
		{},
		{
			"cf-connecting-ip": "203.0.113.141",
		},
	);
	expect(dl.status).toBe(200);
	const stats = (await (await SELF.fetch(`${BASE}/v1/apps/focus-notes/stats`)).json()) as {
		downloads: number;
	};
	expect(stats.downloads).toBe(1);

	const review = await postJson(
		"/v1/apps/focus-notes/reviews",
		{ rating: 5, comment: "Handy little app" },
		{ authorization: `Bearer ${token}`, "cf-connecting-ip": "203.0.113.140" },
	);
	expect(review.status).toBe(201);

	// Approved submissions are locked: they cannot be resubmitted by the user.
	const lockedResubmit = await SELF.fetch(`${BASE}/v1/submissions/${sub.id}/resubmit`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}`, "cf-connecting-ip": "203.0.113.140" },
		body: submissionForm({
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/newer.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(lockedResubmit.status).toBe(403);
	expect(await errorCode(lockedResubmit)).toBe("approved_locked");

	// Approved apps cannot be removed by their submitter.
	const locked = await SELF.fetch(`${BASE}/v1/submissions/${sub.id}`, {
		method: "DELETE",
		headers: { authorization: `Bearer ${token}` },
	});
	expect(locked.status).toBe(403);
	expect(await errorCode(locked)).toBe("approved_locked");

	// Admin overview reports submission counts.
	const overview = (await (
		await SELF.fetch(`${BASE}/v1/admin/overview`, { headers: adminHeaders() })
	).json()) as { submissions: { pending: number; total: number } };
	expect(overview.submissions.total).toBeGreaterThanOrEqual(1);
});

it("lets users resubmit after rejection and delete their own pending submissions", async () => {
	const reg = await postRegister(
		{ name: "Tina", email: "tina@example.com", password: "tinapassword1" },
		{ "cf-connecting-ip": "203.0.113.150" },
	);
	expect(reg.status).toBe(201);
	const token = ((await reg.json()) as AuthResponse).token;
	const authHeaders = { authorization: `Bearer ${token}`, "cf-connecting-ip": "203.0.113.150" };

	const otherReg = await postRegister(
		{ name: "Oscar", email: "oscar@example.com", password: "oscarpassword1" },
		{ "cf-connecting-ip": "203.0.113.151" },
	);
	const otherToken = ((await otherReg.json()) as AuthResponse).token;

	const created = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/menu-clock.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(created.status).toBe(201);
	const sub = ((await created.json()) as { submission: { id: number; slug: string } }).submission;
	expect(sub.slug).toBe("menu-clock");

	// Someone else cannot delete or resubmit it.
	expect(
		(
			await SELF.fetch(`${BASE}/v1/submissions/${sub.id}`, {
				method: "DELETE",
				headers: { authorization: `Bearer ${otherToken}` },
			})
		).status,
	).toBe(404);

	// Admin rejects with a note.
	const rejected = await SELF.fetch(`${BASE}/v1/admin/submissions/${sub.id}/reject`, {
		method: "POST",
		headers: adminHeaders({ "content-type": "application/json" }),
		body: JSON.stringify({ note: "Please add screenshots" }),
	});
	expect(rejected.status).toBe(200);

	const mineRejected = (await (
		await SELF.fetch(`${BASE}/v1/submissions/mine`, { headers: authHeaders })
	).json()) as { submissions: { id: number; status: string; adminNote: string }[] };
	const rejectedRow = mineRejected.submissions.find((item) => item.id === sub.id);
	expect(rejectedRow?.status).toBe("rejected");
	expect(rejectedRow?.adminNote).toBe("Please add screenshots");

	// Resubmit with a package: goes back to pending and clears the note.
	const resubmitted = await SELF.fetch(`${BASE}/v1/submissions/${sub.id}/resubmit`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock",
			description: "Menu Clock puts a tiny analog clock right in your macOS menu bar.",
			package: fakeZip("menu-clock.zip"),
			icon: "",
			screenshots: [],
		}),
	});
	expect(resubmitted.status).toBe(200);
	const resubmittedBody = (await resubmitted.json()) as {
		submission: {
			id: number;
			status: string;
			adminNote: string;
			file: string | null;
			hasFile: boolean;
			slug: string;
		};
	};
	expect(resubmittedBody.submission.status).toBe("pending");
	expect(resubmittedBody.submission.adminNote).toBe("");
	expect(resubmittedBody.submission.slug).toBe("menu-clock");
	expect(resubmittedBody.submission.hasFile).toBe(true);
	expect(resubmittedBody.submission.file).toBeNull();
	const adminAfterResubmit = (await (
		await SELF.fetch(`${BASE}/v1/admin/submissions?status=pending`, { headers: adminHeaders() })
	).json()) as { submissions: { id: number; file: string }[] };
	expect(adminAfterResubmit.submissions.find((item) => item.id === sub.id)?.file).toContain(".zip");

	// Submit again with the same name -> slug stays unique.
	const second = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/menu-clock-2.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(second.status).toBe(201);
	const secondSub = ((await second.json()) as { submission: { id: number; slug: string } })
		.submission;
	expect(secondSub.slug).toBe("menu-clock-2");

	// Daily upload limit: 5 uploads per user per day (new apps, edits and updates share it).
	// Tina has used 3 already: first submit, resubmit and the second submit.
	const third = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock Three",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/menu-clock-3.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(third.status).toBe(201);
	const fourth = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock Four",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/menu-clock-4.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(fourth.status).toBe(201);
	const blocked = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock Five",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/menu-clock-5.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(blocked.status).toBe(429);
	expect(await errorCode(blocked)).toBe("upload_limit");

	// Owner deletes a pending submission; admin can delete any.
	const removeOwn = await SELF.fetch(`${BASE}/v1/submissions/${secondSub.id}`, {
		method: "DELETE",
		headers: authHeaders,
	});
	expect(removeOwn.status).toBe(200);
	const adminRemove = await SELF.fetch(`${BASE}/v1/admin/submissions/${sub.id}`, {
		method: "DELETE",
		headers: adminHeaders(),
	});
	expect(adminRemove.status).toBe(200);
	const mineAfter = (await (
		await SELF.fetch(`${BASE}/v1/submissions/mine`, { headers: authHeaders })
	).json()) as { submissions: { id: number }[] };
	expect(mineAfter.submissions.some((item) => item.id === sub.id)).toBe(false);
	expect(mineAfter.submissions.some((item) => item.id === secondSub.id)).toBe(false);
});

it("blends AI verdicts with lightweight and functional heuristics", () => {
	expect(parseSizeBytes("10.9 MB")).toBe(Math.round(10.9 * 1024 * 1024));
	expect(parseSizeBytes("512 KB")).toBe(512 * 1024);
	expect(parseSizeBytes("183 B")).toBe(183);
	expect(parseSizeBytes("unknown")).toBeNull();

	const baseInput = {
		name: "Menu Clock",
		tagline: "A tiny analog clock for your macOS menu bar",
		category: "Utilities",
		version: "1.0.0",
		description:
			"Menu Bar Clock puts a clean, minimal analog clock right in your macOS menu bar. Lightweight, no Dock icon, and follows your system appearance.",
		size: "3.2 MB",
		minMacos: "macOS 13+",
		download: "uploaded package menu-clock.zip",
	};
	const small = heuristicScore(baseInput);
	expect(small.lightweight).toBe(95);
	expect(small.spam).toBe(false);
	expect(small.functional).toBeGreaterThanOrEqual(80);
	expect(heuristicScore({ ...baseInput, size: "22.0 MB" }).lightweight).toBe(55);
	expect(
		heuristicScore({
			...baseInput,
			description: `${baseInput.description} Download our casino bonus now!`,
		}).spam,
	).toBe(true);
	expect(
		heuristicScore({ ...baseInput, description: `${Array(30).fill("free").join(" ")} app` }).spam,
	).toBe(true);

	const strong = {
		decision: "approve" as const,
		score: 92,
		lightweight: 90,
		functional: 88,
		reason: "Useful lightweight utility",
	};
	const approved = combineVerdict(strong, baseInput);
	expect(approved.decision).toBe("approve");
	expect(approved.score).toBeGreaterThanOrEqual(75);
	expect(approved.lightweight).toBeGreaterThanOrEqual(65);
	expect(approved.functional).toBeGreaterThanOrEqual(65);

	// Model says approve, but a heavy package is not auto-approved.
	const heavyModel = {
		decision: "approve" as const,
		score: 80,
		lightweight: 50,
		functional: 85,
		reason: "ok",
	};
	const heavy = combineVerdict(heavyModel, { ...baseInput, size: "22.0 MB" });
	expect(heavy.decision).toBe("review");
	expect(heavy.lightweight).toBeLessThan(65);

	// Heuristic spam always rejects, even when the model is enthusiastic.
	const spam = combineVerdict(strong, {
		...baseInput,
		description: `${baseInput.description} best casino online`,
	});
	expect(spam.decision).toBe("reject");
	expect(spam.score).toBeLessThanOrEqual(15);

	// A cautious model verdict is promoted when everything is strongly positive.
	const cautious = {
		decision: "review" as const,
		score: 90,
		lightweight: 88,
		functional: 86,
		reason: "unsure",
	};
	expect(combineVerdict(cautious, baseInput).decision).toBe("approve");

	const parsed = parseVerdict(
		'{"decision":"approve","score":88,"lightweight":90,"functional":84,"reason":"Tiny and useful"}',
	);
	expect(parsed?.lightweight).toBe(90);
	expect(parsed?.functional).toBe(84);
	expect(parseVerdict("not json")).toBeNull();
});

function storedZip(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
	const enc = new TextEncoder();
	const parts: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	for (const file of files) {
		const nameBytes = enc.encode(file.name);
		const local = new Uint8Array(30 + nameBytes.length);
		const lv = new DataView(local.buffer);
		lv.setUint32(0, 0x04034b50, true);
		lv.setUint16(4, 20, true);
		lv.setUint32(18, file.data.length, true);
		lv.setUint32(22, file.data.length, true);
		lv.setUint16(26, nameBytes.length, true);
		local.set(nameBytes, 30);
		const cd = new Uint8Array(46 + nameBytes.length);
		const cv = new DataView(cd.buffer);
		cv.setUint32(0, 0x02014b50, true);
		cv.setUint16(4, 20, true);
		cv.setUint16(6, 20, true);
		cv.setUint32(20, file.data.length, true);
		cv.setUint32(24, file.data.length, true);
		cv.setUint16(28, nameBytes.length, true);
		cv.setUint32(42, offset, true);
		cd.set(nameBytes, 46);
		central.push(cd);
		parts.push(local, file.data);
		offset += local.length + file.data.length;
	}
	const cdSize = central.reduce((sum, c) => sum + c.length, 0);
	const eocd = new Uint8Array(22);
	const ev = new DataView(eocd.buffer);
	ev.setUint32(0, 0x06054b50, true);
	ev.setUint16(8, files.length, true);
	ev.setUint16(10, files.length, true);
	ev.setUint32(12, cdSize, true);
	ev.setUint32(16, offset, true);
	const all = new Uint8Array(offset + cdSize + 22);
	let pos = 0;
	for (const part of [...parts, ...central, eocd]) {
		all.set(part, pos);
		pos += part.length;
	}
	return all;
}

const INFO_PLIST_XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
	<key>CFBundleName</key><string>Menu Clock</string>
	<key>CFBundleIdentifier</key><string>com.example.menuclock</string>
	<key>CFBundleShortVersionString</key><string>1.2.0</string>
	<key>CFBundleExecutable</key><string>MenuClock</string>
</dict></plist>`;

it("inspects uploaded packages for app bundles, metadata and suspicious contents", async () => {
	const enc = new TextEncoder();
	const appZip = storedZip([
		{ name: "MenuClock.app/Contents/Info.plist", data: enc.encode(INFO_PLIST_XML) },
		{
			name: "MenuClock.app/Contents/MacOS/MenuClock",
			data: new Uint8Array([0xcf, 0xfa, 0xed, 0xfe]),
		},
		{ name: "MenuClock.app/Contents/Resources/icon.icns", data: new Uint8Array([1, 2, 3]) },
	]);
	const app = await inspectPackage(appZip, "zip");
	expect(app.format).toBe("zip");
	expect(app.valid).toBe(true);
	expect(app.fileCount).toBe(3);
	expect(app.bundleName).toBe("Menu Clock");
	expect(app.bundleVersion).toBe("1.2.0");
	expect(app.bundleId).toBe("com.example.menuclock");
	expect(app.flags).toEqual([]);

	// Embedded frameworks listed first must not shadow the app's own Info.plist.
	const frameworkPlist = INFO_PLIST_XML.replace("Menu Clock", "Sparkle").replace("1.2.0", "2.10.1");
	const withFramework = storedZip([
		{
			name: "Clock.app/Contents/Frameworks/Sparkle.framework/Resources/Info.plist",
			data: enc.encode(frameworkPlist),
		},
		{ name: "Clock.app/Contents/Info.plist", data: enc.encode(INFO_PLIST_XML) },
		{ name: "Clock.app/Contents/MacOS/Clock", data: new Uint8Array([0xcf, 0xfa, 0xed, 0xfe]) },
	]);
	const picked = await inspectPackage(withFramework, "zip");
	expect(picked.bundleName).toBe("Menu Clock");
	expect(picked.bundleVersion).toBe("1.2.0");

	const docsOnly = await inspectPackage(
		storedZip([{ name: "readme.txt", data: enc.encode("just a text file") }]),
		"zip",
	);
	expect(docsOnly.valid).toBe(true);
	expect(docsOnly.flags).toContain("no_executable");
	expect(docsOnly.flags).toContain("no_app_bundle");

	const empty = await inspectPackage(storedZip([]), "zip");
	expect(empty.valid).toBe(true);
	expect(empty.flags).toContain("empty_archive");

	const dmg = new Uint8Array(1024);
	dmg.set(enc.encode("koly"), 1024 - 512);
	const dmgInfo = await inspectPackage(dmg, "dmg");
	expect(dmgInfo.format).toBe("dmg");
	expect(dmgInfo.valid).toBe(true);
	expect(dmgInfo.flags).toEqual([]);

	const broken = await inspectPackage(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), "zip");
	expect(broken.valid).toBe(false);
	expect(broken.flags).toContain("invalid_package");

	const pkg = new Uint8Array(28);
	pkg.set(enc.encode("xar!"), 0);
	const pkgInfo = await inspectPackage(pkg, "pkg");
	expect(pkgInfo.format).toBe("pkg");
	expect(pkgInfo.valid).toBe(true);
});

it("flags package contents that do not match the submitted name or version", () => {
	expect(versionsMatch("1.0.0", "1.0")).toBe(true);
	expect(versionsMatch("v2.1.2", "2.1.2")).toBe(true);
	expect(versionsMatch("1.0.0", "2.3.0")).toBe(false);
	expect(versionsMatch("1.0.0", "")).toBe(true);
	expect(namesMatch("Menu Bar Clock", "Menu Clock")).toBe(false);
	expect(namesMatch("Menu Clock", "MenuClock")).toBe(true);
	expect(namesMatch("Focus Notes", "Focus Notes Pro")).toBe(true);

	const input = {
		name: "Menu Bar Clock",
		tagline: "A tiny analog clock for your macOS menu bar",
		category: "Utilities",
		version: "1.0.0",
		description:
			"Menu Bar Clock puts a clean, minimal analog clock right in your macOS menu bar. Lightweight, no Dock icon, and follows your system appearance.",
		size: "3.2 MB",
		minMacos: "macOS 13+",
		download: "uploaded package menu-clock.zip",
	};
	const strong = {
		decision: "approve" as const,
		score: 92,
		lightweight: 90,
		functional: 88,
		reason: "Useful lightweight utility",
	};

	const matchingInfo = JSON.stringify({
		format: "zip",
		valid: true,
		bundleName: "Menu Bar Clock",
		bundleVersion: "1.0",
		flags: [],
	});
	const matching = heuristicScore({ ...input, packageInfo: matchingInfo });
	expect(matching.mismatch).toBe(false);
	expect(combineVerdict(strong, { ...input, packageInfo: matchingInfo }).decision).toBe("approve");

	// Different version / name inside the package -> never auto-approved.
	const mismatchInfo = JSON.stringify({
		format: "zip",
		valid: true,
		bundleName: "Other Thing",
		bundleVersion: "3.4.5",
		flags: [],
	});
	const mismatch = heuristicScore({ ...input, packageInfo: mismatchInfo });
	expect(mismatch.mismatch).toBe(true);
	const mismatchCombined = combineVerdict(strong, { ...input, packageInfo: mismatchInfo });
	expect(mismatchCombined.decision).toBe("review");
	expect(mismatchCombined.reason).toContain("mismatch");

	// Missing icon / screenshots lowers the functional score and blocks auto-promotion.
	const bare = heuristicScore({ ...input, hasIcon: false, hasScreenshots: false });
	expect(bare.functional).toBeLessThan(
		heuristicScore({ ...input, hasIcon: true, hasScreenshots: true }).functional,
	);
	expect(bare.notes.join(" ")).toContain("missing icon");
	const bareModel = {
		decision: "approve" as const,
		score: 90,
		lightweight: 90,
		functional: 90,
		reason: "fine",
	};
	expect(
		combineVerdict(bareModel, { ...input, hasIcon: false, hasScreenshots: false }).decision,
	).toBe("review");

	// Documents-only archive or broken package -> automatic reject.
	const docs = combineVerdict(strong, {
		...input,
		packageInfo: JSON.stringify({ format: "zip", valid: true, flags: ["no_executable"] }),
	});
	expect(docs.decision).toBe("reject");
	const brokenPkg = combineVerdict(strong, {
		...input,
		packageInfo: JSON.stringify({ format: "zip", valid: false, flags: ["invalid_package"] }),
	});
	expect(brokenPkg.decision).toBe("reject");
});

it("records package inspection results on submissions", async () => {
	const reg = await postRegister(
		{ name: "Pack", email: "pack@example.com", password: "packpassword123" },
		{ "cf-connecting-ip": "203.0.113.160" },
	);
	expect(reg.status).toBe(201);
	const token = ((await reg.json()) as AuthResponse).token;
	const enc = new TextEncoder();
	const zip = storedZip([
		{ name: "Clock.app/Contents/Info.plist", data: enc.encode(INFO_PLIST_XML) },
		{ name: "Clock.app/Contents/MacOS/Clock", data: new Uint8Array([0xcf, 0xfa, 0xed, 0xfe]) },
	]);
	const form = submissionForm({
		name: "Menu Clock",
		version: "9.9.9",
		package: new File([zip], "menu-clock.zip", { type: "application/zip" }),
		icon: "",
		screenshots: [],
	});
	const created = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: { authorization: `Bearer ${token}`, "cf-connecting-ip": "203.0.113.160" },
		body: form,
	});
	expect(created.status).toBe(201);
	const body = (await created.json()) as {
		submission: {
			id: number;
			packageInfo: {
				format: string;
				valid: boolean;
				fileCount: number;
				bundleName: string;
				bundleVersion: string;
				flags: string[];
			};
		};
	};
	const info = body.submission.packageInfo;
	expect(info.format).toBe("zip");
	expect(info.valid).toBe(true);
	expect(info.fileCount).toBe(2);
	expect(info.bundleName).toBe("Menu Clock");
	expect(info.bundleVersion).toBe("1.2.0");
	expect(info.flags).toEqual([]);

	const admin = await SELF.fetch(`${BASE}/v1/admin/submissions?status=all`, {
		headers: adminHeaders(),
	});
	const adminBody = (await admin.json()) as {
		submissions: { id: number; packageInfo: { bundleVersion: string } | null }[];
	};
	const row = adminBody.submissions.find((item) => item.id === body.submission.id);
	expect(row?.packageInfo?.bundleVersion).toBe("1.2.0");
});

it("lets owners stage updates for published apps within the shared daily upload quota", async () => {
	const reg = await postRegister(
		{ name: "Uma", email: "uma@example.com", password: "umapassword123" },
		{ "cf-connecting-ip": "203.0.113.161" },
	);
	expect(reg.status).toBe(201);
	const token = ((await reg.json()) as AuthResponse).token;
	const authHeaders = { authorization: `Bearer ${token}`, "cf-connecting-ip": "203.0.113.161" };

	// Upload 1/3: initial submission.
	const created = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock",
			version: "1.0.0",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/v1.zip",
		}),
	});
	expect(created.status).toBe(201);
	const sub = ((await created.json()) as { submission: { id: number; slug: string } }).submission;
	const approved = await SELF.fetch(`${BASE}/v1/admin/submissions/${sub.id}/approve`, {
		method: "POST",
		headers: adminHeaders(),
	});
	expect(approved.status).toBe(200);

	// Upload 2/3: staged update for the published app.
	const updateRes = await SELF.fetch(`${BASE}/v1/submissions/${sub.id}/update`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock",
			version: "2.0.0",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/v2.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(updateRes.status).toBe(201);
	const update = (
		(await updateRes.json()) as {
			update: {
				id: number;
				submissionId: number;
				status: string;
				version: string;
				file: string | null;
			};
		}
	).update;
	expect(update.submissionId).toBe(sub.id);
	expect(update.status).toBe("pending");
	expect(update.version).toBe("2.0.0");
	expect(update.file).toBe("https://github.com/mqa-test/apps/releases/download/v1/v2.zip");

	// The live version stays unchanged while the update waits for review.
	const communityWhilePending = (await (await SELF.fetch(`${BASE}/v1/apps/community`)).json()) as {
		apps: { slug: string; version: string }[];
	};
	expect(communityWhilePending.apps.find((app) => app.slug === sub.slug)?.version).toBe("1.0.0");

	// Only one pending update per app.
	const secondUpdate = await SELF.fetch(`${BASE}/v1/submissions/${sub.id}/update`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock",
			version: "2.1.0",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/v2-1.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(secondUpdate.status).toBe(409);
	expect(await errorCode(secondUpdate)).toBe("update_pending");

	// The owner sees the update in "my submissions".
	const mine = (await (
		await SELF.fetch(`${BASE}/v1/submissions/mine`, { headers: authHeaders })
	).json()) as { submissions: { id: number }[]; updates: { id: number; status: string }[] };
	expect(mine.updates.some((item) => item.id === update.id && item.status === "pending")).toBe(
		true,
	);

	// Admin queue lists the update with the current live version, then approves it.
	const queue = (await (
		await SELF.fetch(`${BASE}/v1/admin/updates?status=pending`, { headers: adminHeaders() })
	).json()) as {
		updates: { id: number; currentVersion: string; version: string; userEmail: string }[];
		counts: { pending: number };
	};
	const row = queue.updates.find((item) => item.id === update.id);
	expect(row?.currentVersion).toBe("1.0.0");
	expect(row?.userEmail).toBe("uma@example.com");
	expect(queue.counts.pending).toBeGreaterThanOrEqual(1);

	const approveRes = await SELF.fetch(`${BASE}/v1/admin/updates/${update.id}/approve`, {
		method: "POST",
		headers: adminHeaders(),
	});
	expect(approveRes.status).toBe(200);
	const communityAfter = (await (await SELF.fetch(`${BASE}/v1/apps/community`)).json()) as {
		apps: { slug: string; version: string }[];
	};
	expect(communityAfter.apps.find((app) => app.slug === sub.slug)?.version).toBe("2.0.0");

	// Approved updates are locked.
	const lockedUpdate = await SELF.fetch(`${BASE}/v1/updates/${update.id}/resubmit`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock",
			version: "9.9.9",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/v9.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(lockedUpdate.status).toBe(403);
	expect(await errorCode(lockedUpdate)).toBe("update_locked");

	// Upload 3/3: another update, rejected with a note, then deleted by its owner.
	const thirdRes = await SELF.fetch(`${BASE}/v1/submissions/${sub.id}/update`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock",
			version: "3.0.0",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/v3.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(thirdRes.status).toBe(201);
	const third = ((await thirdRes.json()) as { update: { id: number } }).update;
	const rejectRes = await SELF.fetch(`${BASE}/v1/admin/updates/${third.id}/reject`, {
		method: "POST",
		headers: adminHeaders({ "content-type": "application/json" }),
		body: JSON.stringify({ note: "Wrong download link" }),
	});
	expect(rejectRes.status).toBe(200);
	const mineRejected = (await (
		await SELF.fetch(`${BASE}/v1/submissions/mine`, { headers: authHeaders })
	).json()) as { updates: { id: number; status: string; adminNote: string }[] };
	const rejectedRow = mineRejected.updates.find((item) => item.id === third.id);
	expect(rejectedRow?.status).toBe("rejected");
	expect(rejectedRow?.adminNote).toBe("Wrong download link");
	const del = await SELF.fetch(`${BASE}/v1/updates/${third.id}`, {
		method: "DELETE",
		headers: authHeaders,
	});
	expect(del.status).toBe(200);

	// Quota is shared: 3 of 5 daily uploads are used; two more updates fit, the next is refused.
	for (const version of ["4.0.0", "5.0.0"]) {
		const res = await SELF.fetch(`${BASE}/v1/submissions/${sub.id}/update`, {
			method: "POST",
			headers: authHeaders,
			body: submissionForm({
				name: "Menu Clock",
				version,
				download_url: `https://github.com/mqa-test/apps/releases/download/v1/v${version}.zip`,
				icon: "",
				screenshots: [],
			}),
		});
		expect(res.status).toBe(201);
		const made = ((await res.json()) as { update: { id: number } }).update;
		const rej = await SELF.fetch(`${BASE}/v1/admin/updates/${made.id}/reject`, {
			method: "POST",
			headers: adminHeaders({ "content-type": "application/json" }),
			body: JSON.stringify({ note: `skip ${version}` }),
		});
		expect(rej.status).toBe(200);
	}
	const sixth = await SELF.fetch(`${BASE}/v1/submissions/${sub.id}/update`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Menu Clock",
			version: "6.0.0",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/v6.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(sixth.status).toBe(429);
	expect(await errorCode(sixth)).toBe("upload_limit");
});

it("rejects adult content in text and reports image moderation unavailable without AI", async () => {
	const base = {
		name: "Clock",
		tagline: "A tiny analog clock for your macOS menu bar",
		category: "Utilities",
		version: "1.0.0",
		description:
			"Menu Bar Clock puts a clean, minimal analog clock right in your macOS menu bar. Lightweight and simple.",
		size: "3.2 MB",
		minMacos: "macOS 13+",
		download: "uploaded package clock.zip",
	};
	expect(heuristicScore(base).spam).toBe(false);
	expect(
		heuristicScore({ ...base, description: `${base.description} 提供色情视频在线观看` }).spam,
	).toBe(true);
	expect(heuristicScore({ ...base, tagline: "Free porn videos for mac" }).spam).toBe(true);
	expect(heuristicScore({ ...base, description: `${base.description} 黄色小说合集` }).spam).toBe(
		true,
	);
	expect(
		heuristicScore({ ...base, description: `${base.description} online casino bonus` }).spam,
	).toBe(true);
	// "yellow" as a colour word must stay allowed.
	expect(
		heuristicScore({ ...base, description: `${base.description} A yellow note widget.` }).spam,
	).toBe(false);

	// With AI disabled (tests), image moderation reports "unavailable" so callers force manual review.
	const verdict = await moderateImage({
		bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
		mime: "image/png",
	});
	expect(verdict).toBe("unavailable");
});

it("accepts GitHub Releases links up to 1 GB and rejects other hosts", async () => {
	const reg = await postRegister(
		{ name: "Linky", email: "linky@example.com", password: "linkypassword123" },
		{ "cf-connecting-ip": "203.0.113.170" },
	);
	expect(reg.status).toBe(201);
	const token = ((await reg.json()) as AuthResponse).token;
	const authHeaders = { authorization: `Bearer ${token}`, "cf-connecting-ip": "203.0.113.170" };

	// Only GitHub hosts are allowed for download links.
	const badHost = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Link App",
			download_url: "https://example.org/files/app.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(badHost.status).toBe(400);
	expect(await errorCode(badHost)).toBe("download_host_not_allowed");

	// A GitHub Releases link without an uploaded package becomes an external-link submission.
	const linked = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Big App",
			version: "1.0.0",
			download_url: "https://github.com/mqa-test/apps/releases/download/v1/BigApp-1.0.0.dmg",
			icon: "",
			screenshots: [],
		}),
	});
	expect(linked.status).toBe(201);
	const sub = (
		(await linked.json()) as {
			submission: {
				id: number;
				status: string;
				hasFile: boolean;
				packageInfo: { format: string; valid: boolean } | null;
			};
		}
	).submission;
	expect(sub.status).toBe("pending");
	expect(sub.hasFile).toBe(false);
	// Local dev / tests skip the network inspection and record a placeholder.
	expect(sub.packageInfo?.format).toBe("link");
	expect(sub.packageInfo?.valid).toBe(true);

	// Raw GitHub CDN hosts are accepted too.
	const allowed = await SELF.fetch(`${BASE}/v1/submissions`, {
		method: "POST",
		headers: authHeaders,
		body: submissionForm({
			name: "Big App Two",
			version: "1.0.0",
			download_url: "https://objects.githubusercontent.com/apps/BigAppTwo.zip",
			icon: "",
			screenshots: [],
		}),
	});
	expect(allowed.status).toBe(201);
});

it("builds valid plain-text SMTP messages with UTF-8 headers and base64 body", () => {
	const msg = buildSmtpMessage({
		fromName: "MQA MacLite",
		fromEmail: "maxtt.q@icloud.com",
		to: "user@example.com",
		subject: "验证你的邮箱 · Verify your email",
		text: "Hello!\n.leading dot line\n再见",
	});
	expect(msg).toContain("From: MQA MacLite <maxtt.q@icloud.com>");
	expect(msg).toContain("To: <user@example.com>");
	// Non-ASCII subject is RFC 2047 base64 encoded.
	expect(msg).toMatch(/Subject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=/);
	expect(msg).toContain("Content-Type: text/plain; charset=utf-8");
	expect(msg).toContain("Content-Transfer-Encoding: base64");
	// Body is base64 (so the literal dot line is not present) and lines are <= 76 chars.
	const body = msg.split("\r\n\r\n")[1] || "";
	const lines = body.split("\r\n");
	expect(lines.every((line) => line.length <= 76)).toBe(true);
	const binary = atob(lines.join(""));
	const decoded = new TextDecoder().decode(Uint8Array.from(binary, (ch) => ch.charCodeAt(0)));
	expect(decoded).toBe("Hello!\n.leading dot line\n再见");

	// Plain ASCII subject stays readable.
	const plain = buildSmtpMessage({
		fromName: "MQA",
		fromEmail: "a@b.com",
		to: "c@d.com",
		subject: "Plain subject",
		text: "hi",
	});
	expect(plain).toContain("Subject: Plain subject");
});

it("requires an emailed 6-digit code to finish sign-up", async () => {
	const ip = { "cf-connecting-ip": "203.0.113.180" };
	const base = { name: "Cody", email: "cody@example.com", password: "codypassword1" };

	const start = await postJson("/v1/auth/register/start", base, ip);
	expect(start.status).toBe(200);
	const started = (await start.json()) as {
		ok: boolean;
		devCode?: string;
		expiresInSeconds: number;
	};
	expect(started.ok).toBe(true);
	expect(started.devCode).toMatch(/^\d{6}$/);
	expect(started.expiresInSeconds).toBe(600);

	// No account exists yet.
	expect(
		(
			await postJson(
				"/v1/auth/login",
				{ email: base.email, password: base.password },
				{ "cf-connecting-ip": "203.0.113.181" },
			)
		).status,
	).toBe(401);

	// Immediate resend is throttled.
	const again = await postJson("/v1/auth/register/start", base, ip);
	expect(again.status).toBe(429);
	expect(await errorCode(again)).toBe("code_cooldown");

	// Wrong code is rejected.
	const wrong = await postJson(
		"/v1/auth/register/verify",
		{ email: base.email, code: "000000" },
		ip,
	);
	expect(wrong.status).toBe(400);
	expect(await errorCode(wrong)).toBe("code_invalid");

	// Correct code creates a verified account and signs in.
	const verified = await postJson(
		"/v1/auth/register/verify",
		{ email: base.email.toUpperCase(), code: started.devCode },
		ip,
	);
	expect(verified.status).toBe(201);
	const account = (await verified.json()) as AuthResponse & { user: { emailVerified: boolean } };
	expect(account.user.email).toBe("cody@example.com");
	expect(account.user.emailVerified).toBe(true);
	expect(account.token.length).toBeGreaterThan(30);

	// Once registered, starting again reports the email as taken.
	const duplicate = await postJson(
		"/v1/auth/register/start",
		{ ...base, email: "CODY@example.com" },
		{ "cf-connecting-ip": "203.0.113.182" },
	);
	expect(duplicate.status).toBe(409);
	expect(await errorCode(duplicate)).toBe("email_taken");

	// Too many wrong attempts locks the pending code.
	const ip2 = { "cf-connecting-ip": "203.0.113.183" };
	const start2 = await postJson(
		"/v1/auth/register/start",
		{ name: "Ada", email: "ada@example.com", password: "adapassword123" },
		ip2,
	);
	expect(start2.status).toBe(200);
	const code2 = ((await start2.json()) as { devCode?: string }).devCode ?? "";
	for (let i = 0; i < 5; i += 1) {
		const bad = await postJson(
			"/v1/auth/register/verify",
			{ email: "ada@example.com", code: "111111" },
			ip2,
		);
		expect(bad.status).toBe(400);
	}
	const locked = await postJson(
		"/v1/auth/register/verify",
		{ email: "ada@example.com", code: code2 },
		ip2,
	);
	expect(locked.status).toBe(429);
	expect(await errorCode(locked)).toBe("code_attempts");
});

it("rejects disposable email domains at sign-up", async () => {
	const res = await postJson(
		"/v1/auth/register",
		{ name: "Temp", email: "someone@mailinator.com", password: "password123" },
		{ "cf-connecting-ip": "203.0.113.190" },
	);
	expect(res.status).toBe(400);
	expect(await errorCode(res)).toBe("email_disposable");
});

async function errorCode(response: Response): Promise<string> {
	return ((await response.json()) as { error: { code: string } }).error.code;
}
