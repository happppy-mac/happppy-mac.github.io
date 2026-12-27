import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [
		cloudflareTest({
			config: true,
			// Tests never touch real secrets: a fixed admin token is injected here.
			miniflare: {
				bindings: {
					ADMIN_TOKEN: "test-admin-token",
					// Small limits keep the rate-limit tests fast.
					DOWNLOAD_RATE_LIMIT_PER_HOUR: "3",
					ADMIN_FAIL_LIMIT: "3",
					REGISTER_RATE_LIMIT_PER_HOUR: "3",
					LOGIN_FAIL_LIMIT: "3",
				},
			},
		}),
	],
});
