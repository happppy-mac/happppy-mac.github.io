import { env } from "cloudflare:workers";

/** Placeholder value stored in unconfigured secret slots so deploys succeed. */
export function isPlaceholderSecret(value: string | undefined): boolean {
	const trimmed = (value ?? "").trim();
	return !trimmed || trimmed === "disabled";
}

/** True when a Resend API key is configured on the Worker. */
export function emailConfigured(): boolean {
	return !isPlaceholderSecret(env.RESEND_API_KEY);
}

export type MailInput = {
	to: string;
	subject: string;
	text: string;
};

/**
 * Send a plain-text email through Resend (https://resend.com).
 * Without RESEND_API_KEY nothing is sent: in local dev it is logged instead.
 */
export async function sendEmail(input: MailInput): Promise<boolean> {
	const apiKey = (env.RESEND_API_KEY ?? "").trim();
	if (isPlaceholderSecret(apiKey)) {
		if (env.LOCAL_DEV === "true") {
			console.log(
				JSON.stringify({
					message: "dev email (not actually sent)",
					to: input.to,
					subject: input.subject,
					text: input.text,
				}),
			);
			return true;
		}
		return false;
	}

	try {
		const from = (env.MAIL_FROM ?? "").trim() || "MQA MacLite <onboarding@resend.dev>";
		const response = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				authorization: `Bearer ${apiKey}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				from,
				to: [input.to],
				subject: input.subject,
				text: input.text,
			}),
		});
		if (!response.ok) {
			console.error(JSON.stringify({ message: "resend send failed", status: response.status }));
			return false;
		}
		return true;
	} catch (error) {
		console.error(
			JSON.stringify({
				message: "resend request error",
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return false;
	}
}

/** Notify the site owner (NOTIFY_EMAIL). Silently skipped if email is not configured. */
export async function notifyOwner(subject: string, text: string): Promise<void> {
	const to = (env.NOTIFY_EMAIL ?? "").trim();
	if (!to) return;
	await sendEmail({ to, subject, text });
}

/** Send one announcement email to many recipients in batches of 50 (Resend batch API). */
export async function sendBroadcast(
	recipients: string[],
	subject: string,
	text: string,
): Promise<{ sent: number; failed: number }> {
	if (recipients.length === 0) return { sent: 0, failed: 0 };
	const apiKey = (env.RESEND_API_KEY ?? "").trim();
	const from = (env.MAIL_FROM ?? "").trim() || "MQA MacLite <onboarding@resend.dev>";

	if (isPlaceholderSecret(apiKey)) {
		if (env.LOCAL_DEV === "true") {
			console.log(
				JSON.stringify({
					message: "dev broadcast (not sent)",
					recipients: recipients.length,
					subject,
				}),
			);
			return { sent: recipients.length, failed: 0 };
		}
		throw new Error("email_not_configured");
	}

	let sent = 0;
	let failed = 0;
	for (let index = 0; index < recipients.length; index += 50) {
		const batch = recipients.slice(index, index + 50);
		try {
			const response = await fetch("https://api.resend.com/emails/batch", {
				method: "POST",
				headers: {
					authorization: `Bearer ${apiKey}`,
					"content-type": "application/json",
				},
				body: JSON.stringify(
					batch.map((to) => ({
						from,
						to: [to],
						subject,
						text,
					})),
				),
			});
			if (response.ok) sent += batch.length;
			else failed += batch.length;
		} catch {
			failed += batch.length;
		}
	}
	return { sent, failed };
}
