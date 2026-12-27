import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => {
	const isProd = mode === "production";

	return {
		worker: {
			name: "mqa-api",
			compatibilityDate: "2026-11-19",
			compatibilityFlags: ["nodejs_compat"],
			entrypoint,
			workersDev: true,
			observability: {
				enabled: true,
				logs: { enabled: true, headSamplingRate: 1 },
				traces: { enabled: true, headSamplingRate: 0.01 },
			},
			env: {
				DB: bindings.d1({ name: "mqa-api-db" }),
				ADMIN_TOKEN: bindings.secret(),
				// Comma-separated list of browser origins allowed to call the API.
				ALLOWED_ORIGINS: bindings.text("https://happppy-mac.github.io"),
				CONTACT_RATE_LIMIT_PER_HOUR: bindings.text("5"),
				// Local databases are created and seeded by the Worker; production uses migrations.
				LOCAL_DEV: bindings.text(isProd ? "false" : "true"),
			},
		},
	};
});
