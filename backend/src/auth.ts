import { env } from "cloudflare:workers";
import { ApiError, clientIp } from "./http.ts";
import { adminFailLimit, adminFailWindowMs, consumeRateLimit, getRateCount } from "./db.ts";

export async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array {
	const bytes = new Uint8Array(hex.length / 2);
	for (let index = 0; index < bytes.length; index += 1) {
		bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
	}
	return bytes;
}

/** Constant-time comparison after hashing both values to a fixed size. */
export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
	const [aHash, bHash] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
	return crypto.subtle.timingSafeEqual(hexToBytes(aHash), hexToBytes(bHash));
}

/**
 * Admin endpoints are protected by the X-Admin-Token header.
 * Repeated wrong tokens from the same IP are throttled so the token cannot be brute-forced.
 */
export async function requireAdmin(request: Request): Promise<void> {
	const expected = (env.ADMIN_TOKEN ?? "").trim();
	if (!expected) {
		throw new ApiError(503, "admin_not_configured", "Admin token is not configured on the server");
	}

	const ipHash = await sha256Hex(`mqa-admin:${clientIp(request)}`);
	const limit = adminFailLimit();
	const windowMs = adminFailWindowMs();
	if ((await getRateCount("admin-fail", ipHash, windowMs)) >= limit) {
		throw new ApiError(
			429,
			"too_many_attempts",
			"Too many failed attempts. Please try again later.",
		);
	}

	const provided = (request.headers.get("x-admin-token") ?? "").trim();
	const matches = await timingSafeEqual(provided, expected);
	if (!provided || !matches) {
		await consumeRateLimit("admin-fail", ipHash, limit, windowMs);
		throw new ApiError(401, "admin_unauthorized", "Admin token is missing or incorrect");
	}
}
