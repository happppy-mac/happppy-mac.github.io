// 线上冒烟测试：检查关键页面、静态资源和公开 API 是否正常
// 运行：node --test tests/smoke.test.mjs
// 可通过环境变量 SMOKE_SITE / SMOKE_API 指向其它地址（例如本地预览）
import { test } from "node:test";
import assert from "node:assert/strict";

const SITE = (process.env.SMOKE_SITE || "https://happppy-mac.github.io").replace(/\/+$/, "");
const API = (process.env.SMOKE_API || "https://mqa-api.mqa-malite.workers.dev").replace(/\/+$/, "");

async function getText(url, headers = {}) {
	const res = await fetch(url, { headers });
	return { status: res.status, text: await res.text() };
}

const pages = [
	["index.html", ["MQA-MacLite", "hero-fullscreen", "timeline-container"]],
	["software.html", ["MQA-MacLite", "app-search", "featured-track"]],
	["popular.html", ["MQA-MacLite", "chart-list", "chart-periods"]],
	["contact.html", ["MQA-MacLite", "contact-form", "home-stats"]],
	["account.html", ["MQA-MacLite", "auth-view", "forgot-view"]],
	["submit.html", ["MQA-MacLite", "submit-auth", "submission-form", "my-submissions"]],
	["privacy.html", ["MQA-MacLite", "legal-container"]],
	["terms.html", ["MQA-MacLite", "legal-container"]],
	["admin.html", ["MQA-MacLite", "login-view", "dashboard-view", "broadcast-form"]],
];

for (const [path, markers] of pages) {
	test(`page ${path} loads`, async () => {
		const { status, text } = await getText(`${SITE}/${path}?smoke=${Date.now()}`);
		assert.equal(status, 200);
		for (const marker of markers) assert.ok(text.includes(marker), `${path} should contain ${marker}`);
	});
}

test("static assets and SEO files exist", async () => {
	const manifest = await getText(`${SITE}/manifest.webmanifest`);
	assert.equal(manifest.status, 200);
	assert.equal(JSON.parse(manifest.text).short_name, "MacLite");

	const sw = await getText(`${SITE}/sw.js`);
	assert.equal(sw.status, 200);
	assert.ok(sw.text.includes("mqa-v"));

	const robots = await getText(`${SITE}/robots.txt`);
	assert.equal(robots.status, 200);
	assert.ok(robots.text.includes("Disallow: /admin.html"));
	assert.ok(robots.text.includes("sitemap.xml"));

	const sitemap = await getText(`${SITE}/sitemap.xml`);
	assert.equal(sitemap.status, 200);
	assert.ok(sitemap.text.includes("popular.html"));
	assert.ok(sitemap.text.includes("privacy.html"));

	const css = await getText(`${SITE}/style.css`);
	assert.ok(css.text.includes("prefers-color-scheme: dark"));
});

test("public API endpoints respond", async () => {
	const health = await getText(`${API}/v1/health`);
	assert.equal(health.status, 200);
	assert.equal(JSON.parse(health.text).ok, true);

	const stats = await getText(`${API}/v1/stats`);
	assert.equal(stats.status, 200);
	const statsBody = JSON.parse(stats.text);
	assert.equal(typeof statsBody.downloads, "number");
	assert.equal(typeof statsBody.users, "number");
	assert.equal(typeof statsBody.apps, "number");

	const weekly = await getText(`${API}/v1/apps/stats?period=week`);
	assert.equal(weekly.status, 200);
	assert.ok(Array.isArray(JSON.parse(weekly.text).apps));

	const reviews = await getText(`${API}/v1/apps/iym-autoclicker/reviews`);
	assert.equal(reviews.status, 200);
	assert.ok(Array.isArray(JSON.parse(reviews.text).reviews));

	// 管理接口未带 token 时必须拒绝
	const admin = await getText(`${API}/v1/admin/overview`);
	assert.equal(admin.status, 401);

	const backup = await getText(`${API}/v1/admin/backup`);
	assert.equal(backup.status, 401);
});
