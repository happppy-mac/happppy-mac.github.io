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
	headers.set("cache-control", "no-store");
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

export async function readJson<T>(request: Request): Promise<T> {
	const text = await request.text();
	if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
		throw new ApiError(413, "body_too_large", "Request body is too large");
	}
	if (!text.trim()) {
		throw new ApiError(400, "bad_json", "Request body is not valid JSON");
	}
	try {
		return JSON.parse(text) as T;
	} catch {
		throw new ApiError(400, "bad_json", "Request body is not valid JSON");
	}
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
