import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [
		cloudflareTest({
			config: true,
			// Tests never touch real secrets: a fixed admin token is injected here.
			miniflare: { bindings: { ADMIN_TOKEN: "test-admin-token" } },
		}),
	],
});
