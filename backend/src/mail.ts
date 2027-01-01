import { env } from "cloudflare:workers";
import { connect } from "cloudflare:sockets";

/** Placeholder value stored in unconfigured secret slots so deploys succeed. */
export function isPlaceholderSecret(value: string | undefined): boolean {
	const trimmed = (value ?? "").trim();
	return !trimmed || trimmed === "disabled";
}

function brevoKey(): string {
	return (env.BREVO_API_KEY ?? "").trim();
}

function resendKey(): string {
	return (env.RESEND_API_KEY ?? "").trim();
}

/**
 * Which email provider to use.
 * MAIL_PROVIDER=auto (default): Brevo when BREVO_API_KEY is set, otherwise Resend.
 * MAIL_PROVIDER=brevo / resend forces one provider.
 */
function smtpPass(): string {
	return (env.SMTP_PASS ?? "").trim();
}

function mailProvider(): "smtp" | "brevo" | "resend" | null {
	const preferred = (env.MAIL_PROVIDER ?? "auto").trim().toLowerCase();
	const hasSmtp = !isPlaceholderSecret(smtpPass());
	const hasBrevo = !isPlaceholderSecret(brevoKey());
	const hasResend = !isPlaceholderSecret(resendKey());
	if (preferred === "smtp") return hasSmtp ? "smtp" : null;
	if (preferred === "brevo") return hasBrevo ? "brevo" : null;
	if (preferred === "resend") return hasResend ? "resend" : null;
	if (hasSmtp) return "smtp";
	if (hasBrevo) return "brevo";
	return hasResend ? "resend" : null;
}

/** True when an email provider (Brevo or Resend) is configured on the Worker. */
export function emailConfigured(): boolean {
	return mailProvider() !== null;
}

export type MailInput = {
	to: string;
	subject: string;
	text: string;
};

const DEFAULT_FROM = "MQA MacLite <onboarding@resend.dev>";

function mailFrom(): string {
	return (env.MAIL_FROM ?? "").trim() || DEFAULT_FROM;
}

function parseFrom(from: string): { name: string; email: string } {
	const match = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
	if (match) {
		return {
			name: match[1].replace(/^"|"$/g, "").trim() || "MQA MacLite",
			email: match[2].trim(),
		};
	}
	return { name: "MQA MacLite", email: from.trim() };
}

async function sendViaResend(apiKey: string, input: MailInput): Promise<boolean> {
	try {
		const response = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				authorization: `Bearer ${apiKey}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				from: mailFrom(),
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

async function sendViaBrevo(apiKey: string, input: MailInput): Promise<boolean> {
	try {
		const sender = parseFrom(mailFrom());
		const response = await fetch("https://api.brevo.com/v3/smtp/email", {
			method: "POST",
			headers: {
				"api-key": apiKey,
				accept: "application/json",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				sender,
				to: [{ email: input.to }],
				subject: input.subject,
				textContent: input.text,
			}),
		});
		if (!response.ok) {
			const detail = await response.text().catch(() => "");
			console.error(
				JSON.stringify({
					message: "brevo send failed",
					status: response.status,
					detail: detail.slice(0, 300),
				}),
			);
			return false;
		}
		return true;
	} catch (error) {
		console.error(
			JSON.stringify({
				message: "brevo request error",
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return false;
	}
}

// ---------- SMTP (e.g. iCloud Mail smtp.mail.me.com:465 with an app-specific password) ----------

function encodeHeaderWord(value: string): string {
	if (/^[\x20-\x7e]*$/.test(value)) return value;
	const bytes = new TextEncoder().encode(value);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return `=?UTF-8?B?${btoa(binary)}?=`;
}

function base64Lines(text: string, width = 76): string[] {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	const encoded = btoa(binary);
	const lines: string[] = [];
	for (let i = 0; i < encoded.length; i += width) lines.push(encoded.slice(i, i + width));
	return lines.length ? lines : [""];
}

/** Build a plain-text RFC 5322 message (exported for tests). */
export function buildSmtpMessage(input: {
	fromName: string;
	fromEmail: string;
	to: string;
	subject: string;
	text: string;
}): string {
	const domain = input.fromEmail.split("@")[1] || "localhost";
	const messageId = `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 10)}@${domain}>`;
	const headers = [
		`From: ${encodeHeaderWord(input.fromName)} <${input.fromEmail}>`,
		`To: <${input.to}>`,
		`Subject: ${encodeHeaderWord(input.subject)}`,
		`Date: ${new Date().toUTCString()}`,
		`Message-ID: ${messageId}`,
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=utf-8",
		"Content-Transfer-Encoding: base64",
	];
	const body = base64Lines(input.text);
	const raw = [...headers, "", ...body].join("\r\n");
	// Dot-stuffing for SMTP DATA.
	return raw
		.split("\r\n")
		.map((line) => (line.startsWith(".") ? `.${line}` : line))
		.join("\r\n");
}

function base64Utf8(value: string): string {
	const bytes = new TextEncoder().encode(value);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
}

async function sendViaSmtp(input: MailInput): Promise<boolean> {
	const host = (env.SMTP_HOST ?? "").trim() || "smtp.mail.me.com";
	const port = Number.parseInt(env.SMTP_PORT ?? "", 10) || 465;
	const from = parseFrom(mailFrom());
	const fallbackUser = from.email.endsWith("@resend.dev") ? "" : from.email;
	const user = (env.SMTP_USER ?? "").trim() || fallbackUser;
	const pass = smtpPass();
	const fromEmail = from.email.endsWith("@resend.dev") && user ? user : from.email;
	if (!user) {
		console.error(JSON.stringify({ message: "smtp send failed", reason: "smtp_user_missing" }));
		return false;
	}

	let socket: ReturnType<typeof connect> | null = null;
	let step = "connect";
	try {
		socket = connect(
			{ hostname: host, port },
			{ secureTransport: port === 465 ? "on" : "starttls", allowHalfOpen: false },
		);
		const writer = socket.writable.getWriter();
		const reader = socket.readable.getReader();
		const encoder = new TextEncoder();
		const decoder = new TextDecoder();

		let buffer = "";
		const pendingLines: string[] = [];
		const nextLine = async (): Promise<string> => {
			for (;;) {
				if (pendingLines.length > 0) return pendingLines.shift() as string;
				const { value, done } = await reader.read();
				if (done) throw new Error("connection closed by server");
				buffer += decoder.decode(value, { stream: true });
				let index = buffer.indexOf("\r\n");
				while (index !== -1) {
					pendingLines.push(buffer.slice(0, index));
					buffer = buffer.slice(index + 2);
					index = buffer.indexOf("\r\n");
				}
			}
		};
		const readResponse = async (): Promise<{ code: number; text: string }> => {
			let line = await nextLine();
			while (line.length > 0 && /^\d{3}-/.test(line)) {
				line = await nextLine();
			}
			const code = Number(line.slice(0, 3));
			return { code: Number.isFinite(code) ? code : 0, text: line };
		};
		const send = async (command: string): Promise<void> => {
			await writer.write(encoder.encode(`${command}\r\n`));
		};
		const expect = async (expected: number[], label: string): Promise<void> => {
			step = label;
			const res = await readResponse();
			if (!expected.includes(res.code)) {
				throw new Error(`${label}: unexpected SMTP reply ${res.code} ${res.text.slice(0, 80)}`);
			}
		};

		await expect([220], "greeting");
		await send("EHLO mqa-maclite.workers.dev");
		await expect([250], "EHLO");
		await send("AUTH LOGIN");
		await expect([334], "AUTH LOGIN");
		await send(base64Utf8(user));
		await expect([334], "username");
		await send(base64Utf8(pass));
		await expect([235], "password");
		await send(`MAIL FROM:<${fromEmail}>`);
		await expect([250], "MAIL FROM");
		await send(`RCPT TO:<${input.to}>`);
		await expect([250, 251], "RCPT TO");
		await send("DATA");
		await expect([354], "DATA");
		const message = buildSmtpMessage({
			fromName: from.name,
			fromEmail,
			to: input.to,
			subject: input.subject,
			text: input.text,
		});
		step = "message body";
		await writer.write(encoder.encode(`${message}\r\n.\r\n`));
		await expect([250], "message accepted");
		step = "quit";
		try {
			await send("QUIT");
			await readResponse();
		} catch {
			// The message was already accepted; ignore close errors.
		}
		return true;
	} catch (error) {
		console.error(
			JSON.stringify({
				message: "smtp send failed",
				step,
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return false;
	} finally {
		if (socket) {
			socket.close().catch(() => undefined);
		}
	}
}

function devLog(input: MailInput): boolean {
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

/**
 * Send a plain-text email through Brevo or Resend (see mailProvider()).
 * Without any provider configured nothing is sent: in local dev it is logged instead.
 */
// ---------- EmailJS (user-facing emails: sign-up codes, password resets) ----------

export function emailjsConfigured(): boolean {
	return !!(
		(env.EMAILJS_SERVICE_ID ?? "").trim() &&
		(env.EMAILJS_TEMPLATE_ID ?? "").trim() &&
		(env.EMAILJS_PUBLIC_KEY ?? "").trim()
	);
}

async function sendViaEmailJS(input: MailInput): Promise<boolean> {
	const serviceId = (env.EMAILJS_SERVICE_ID ?? "").trim();
	const templateId = (env.EMAILJS_TEMPLATE_ID ?? "").trim();
	const publicKey = (env.EMAILJS_PUBLIC_KEY ?? "").trim();
	const privateKey = (env.EMAILJS_PRIVATE_KEY ?? "").trim();
	const payload: Record<string, unknown> = {
		service_id: serviceId,
		template_id: templateId,
		user_id: publicKey,
		template_params: {
			to_email: input.to,
			subject: input.subject,
			message: input.text,
		},
	};
	if (!isPlaceholderSecret(privateKey)) payload.accessToken = privateKey;
	try {
		const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(payload),
		});
		if (!response.ok) {
			const detail = await response.text().catch(() => "");
			console.error(
				JSON.stringify({
					message: "emailjs send failed",
					status: response.status,
					detail: detail.slice(0, 300),
				}),
			);
			return false;
		}
		return true;
	} catch (error) {
		console.error(
			JSON.stringify({
				message: "emailjs request error",
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return false;
	}
}

/**
 * Send a user-facing email (sign-up code / password reset / verification).
 * Uses EmailJS when configured, otherwise falls back to the regular provider.
 */
export async function sendUserEmail(input: MailInput): Promise<boolean> {
	if (env.LOCAL_DEV === "true") return devLog(input);
	if (emailjsConfigured()) return await sendViaEmailJS(input);
	return await sendEmail(input);
}

export async function sendEmail(input: MailInput): Promise<boolean> {
	// Local dev and the test suite must NEVER send real email, even if a real
	// provider secret happens to be present in the local environment.
	if (env.LOCAL_DEV === "true") return devLog(input);
	const provider = mailProvider();
	if (provider === "smtp") return await sendViaSmtp(input);
	if (provider === "brevo") return await sendViaBrevo(brevoKey(), input);
	if (provider === "resend") return await sendViaResend(resendKey(), input);
	return devLog(input);
}

/** Notify the site owner (NOTIFY_EMAIL). Silently skipped if email is not configured. */
export async function notifyOwner(subject: string, text: string): Promise<void> {
	const to = (env.NOTIFY_EMAIL ?? "").trim();
	if (!to) return;
	await sendEmail({ to, subject, text });
}

/** Send one announcement email to many recipients. */
export async function sendBroadcast(
	recipients: string[],
	subject: string,
	text: string,
): Promise<{ sent: number; failed: number }> {
	if (recipients.length === 0) return { sent: 0, failed: 0 };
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
	const provider = mailProvider();

	if (!provider) {
		throw new Error("email_not_configured");
	}

	if (provider === "smtp") {
		let sent = 0;
		let failed = 0;
		for (const to of recipients) {
			const ok = await sendViaSmtp({ to, subject, text });
			if (ok) sent += 1;
			else failed += 1;
		}
		return { sent, failed };
	}

	if (provider === "brevo") {
		// Brevo has no batch endpoint: send one by one with small concurrency.
		let sent = 0;
		let failed = 0;
		const chunkSize = 5;
		for (let index = 0; index < recipients.length; index += chunkSize) {
			const chunk = recipients.slice(index, index + chunkSize);
			const results = await Promise.all(
				chunk.map((to) => sendViaBrevo(brevoKey(), { to, subject, text })),
			);
			for (const ok of results) {
				if (ok) sent += 1;
				else failed += 1;
			}
		}
		return { sent, failed };
	}

	const apiKey = resendKey();
	const from = mailFrom();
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
