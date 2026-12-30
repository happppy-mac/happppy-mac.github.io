export class ApiError extends Error {
	readonly status: number;
	readonly code: string;

	constructor(status: number, code: string, message: string) {
		super(message);
		this.name = "ApiError";
		this.status = status;
		this.code = code;
	}
}

export function json(data: unknown, init: ResponseInit = {}): Response {
	const headers = new Headers(init.headers);
	headers.set("content-type", "application/json; charset=utf-8");
	if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
	headers.set("x-content-type-options", "nosniff");
	return new Response(JSON.stringify(data), { ...init, headers });
}

export function fail(
	status: number,
	code: string,
	message: string,
	extra: Record<string, unknown> = {},
): Response {
	return json({ error: { code, message, ...extra } }, { status });
}

export function withHeaders(response: Response, headers: Record<string, string>): Response {
	const merged = new Headers(response.headers);
	for (const [name, value] of Object.entries(headers)) {
		merged.set(name, value);
	}
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers: merged,
	});
}

const MAX_BODY_BYTES = 32 * 1024;

/** Read the request body as text, refusing anything over MAX_BODY_BYTES without buffering it all. */
async function readBodyText(request: Request): Promise<string> {
	// Reject obviously oversized bodies before reading a single byte.
	const declared = Number(request.headers.get("content-length") ?? "");
	if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
		throw new ApiError(413, "body_too_large", "Request body is too large");
	}

	if (!request.body) return "";
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > MAX_BODY_BYTES) {
			await reader.cancel().catch(() => undefined);
			throw new ApiError(413, "body_too_large", "Request body is too large");
		}
		chunks.push(value);
	}

	const combined = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		combined.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(combined);
}

export async function readJson<T>(request: Request): Promise<T> {
	const text = await readBodyText(request);
	if (!text.trim()) {
		throw new ApiError(400, "bad_json", "Request body is not valid JSON");
	}
	try {
		return JSON.parse(text) as T;
	} catch {
		throw new ApiError(400, "bad_json", "Request body is not valid JSON");
	}
}

/** Best-effort client IP (Cloudflare sets CF-Connecting-IP on every request). */
export function clientIp(request: Request): string {
	const direct = request.headers.get("cf-connecting-ip");
	if (direct) return direct.trim();
	const forwarded = request.headers.get("x-forwarded-for");
	if (forwarded) return forwarded.split(",")[0].trim();
	return "unknown";
}

/** Replace control characters with spaces; optionally keep line breaks. */
function cleanControlChars(value: string, keepNewlines: boolean): string {
	let out = "";
	for (const char of value) {
		const code = char.codePointAt(0) ?? 0;
		const isControl = code < 0x20 || code === 0x7f;
		if (!isControl) {
			out += char;
		} else if (keepNewlines && char === "\n") {
			out += "\n";
		} else {
			out += " ";
		}
	}
	return out;
}

/** Trim control characters and cap single-line user input. */
export function asString(value: unknown, maxLength: number): string {
	if (typeof value !== "string") return "";
	return cleanControlChars(value, false).trim().slice(0, maxLength);
}

/** Like asString, but keeps line breaks for multi-line text. */
export function asMultilineString(value: unknown, maxLength: number): string {
	if (typeof value !== "string") return "";
	return cleanControlChars(value.replace(/\r\n?/g, "\n"), true)
		.replace(/\n{4,}/g, "\n\n\n")
		.trim()
		.slice(0, maxLength);
}

export function asInt(value: unknown, min: number, max: number, fallback: number): number {
	if (value === null || value === undefined || value === "") return fallback;
	const number = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(number)) return fallback;
	return Math.min(max, Math.max(min, Math.round(number)));
}
