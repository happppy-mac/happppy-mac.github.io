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
