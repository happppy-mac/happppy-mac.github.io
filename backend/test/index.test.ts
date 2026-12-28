import { SELF } from "cloudflare:test";
import { expect, it } from "vite-plus/test";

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

	const badEmail = await postJson("/v1/auth/register", { ...base, email: "nope" }, ip);
	expect(badEmail.status).toBe(400);
	expect(await errorCode(badEmail)).toBe("email_invalid");

	const shortPassword = await postJson("/v1/auth/register", { ...base, password: "short" }, ip);
	expect(shortPassword.status).toBe(400);
	expect(await errorCode(shortPassword)).toBe("password_too_short");

	const created = await postJson("/v1/auth/register", base, ip);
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
	const duplicate = await postJson(
		"/v1/auth/register",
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
	const registered = await postJson(
		"/v1/auth/register",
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
	const registered = await postJson(
		"/v1/auth/register",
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
		const created = await postJson(
			"/v1/auth/register",
			{ name: `User ${index}`, email: `signup${index}@example.com`, password: "password123" },
			ip,
		);
		expect(created.status).toBe(201);
	}
	const limited = await postJson(
		"/v1/auth/register",
		{ name: "User 4", email: "signup4@example.com", password: "password123" },
		ip,
	);
	expect(limited.status).toBe(429);
	expect(await errorCode(limited)).toBe("rate_limited");
});

it("lets a signed-in user rename themselves, change password and delete the account", async () => {
	const registered = await postJson(
		"/v1/auth/register",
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
	const registered = await postJson(
		"/v1/auth/register",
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

async function errorCode(response: Response): Promise<string> {
	return ((await response.json()) as { error: { code: string } }).error.code;
}
