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
				// Cloudflare Turnstile (human verification on the sign-up form)
				TURNSTILE_SECRET_KEY: bindings.secret(),
				// Comma-separated list of browser origins allowed to call the API.
				ALLOWED_ORIGINS: bindings.text("https://happppy-mac.github.io"),
				// Comma-separated slugs of real apps (keep in sync with content/apps.json).
				ALLOWED_APP_SLUGS: bindings.text("iym-autoclicker"),
				CONTACT_RATE_LIMIT_PER_HOUR: bindings.text("5"),
				DOWNLOAD_RATE_LIMIT_PER_HOUR: bindings.text("30"),
				ADMIN_FAIL_LIMIT: bindings.text("10"),
				ADMIN_FAIL_WINDOW_MINUTES: bindings.text("15"),
				REGISTER_RATE_LIMIT_PER_HOUR: bindings.text("10"),
				LOGIN_FAIL_LIMIT: bindings.text("10"),
				LOGIN_FAIL_WINDOW_MINUTES: bindings.text("15"),
				// Public site URL used in email links (password reset / verification)
				SITE_URL: bindings.text("https://happppy-mac.github.io"),
				// Owner notifications (new messages, reviews, subscribers) go here
				NOTIFY_EMAIL: bindings.text("maxtt.q@icloud.com"),
				// Resend (https://resend.com) for password reset / verification emails
				RESEND_API_KEY: bindings.secret(),
				// Email provider: "auto" (Brevo if BREVO_API_KEY set, else Resend), "brevo" or "resend"
				MAIL_PROVIDER: bindings.text("auto"),
				BREVO_API_KEY: bindings.secret(),
				// SMTP sending with an existing mailbox (e.g. iCloud Mail + app-specific password)
				SMTP_HOST: bindings.text("smtp.mail.me.com"),
				SMTP_PORT: bindings.text("465"),
				SMTP_USER: bindings.text("maxtt.q@icloud.com"),
				SMTP_PASS: bindings.secret(),
				// EmailJS (user-facing emails: sign-up codes and password resets)
				EMAILJS_SERVICE_ID: bindings.text("service_2kk7i6u"),
				EMAILJS_TEMPLATE_ID: bindings.text(""),
				EMAILJS_PUBLIC_KEY: bindings.text(""),
				EMAILJS_PRIVATE_KEY: bindings.secret(),
				MAIL_FROM: bindings.text("MQA MacLite <maxtt.q@icloud.com>"),
				// GitHub OAuth app (Settings -> Developer settings -> OAuth Apps)
				GITHUB_CLIENT_ID: bindings.text("Ov23likIWTZX2v8j2B1n"),
				GITHUB_CLIENT_SECRET: bindings.secret(),
				// Uploaded icons / screenshots / packages for community app submissions
				UPLOADS: bindings.kv({ id: "06743948f0854a46820fdf4aedc4b54b" }),
				// Workers AI review for submissions (only switched on in production)
				AI: bindings.ai(),
				AI_ENABLED: bindings.text(isProd ? "true" : "false"),
				AI_MODEL: bindings.text("@cf/meta/llama-3.3-70b-instruct-fp8-fast"),
				AI_AUTO_APPROVE: bindings.text("true"),
				// Local databases are created and seeded by the Worker; production uses migrations.
				LOCAL_DEV: bindings.text(isProd ? "false" : "true"),
			},
		},
	};
});
