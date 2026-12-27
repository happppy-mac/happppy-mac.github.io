import { env } from "cloudflare:workers";
import { ApiError, clientIp } from "./http.ts";
import {
	adminFailLimit,
	adminFailWindowMs,
	consumeRateLimit,
	deleteUserSession,
	findUserSession,
	getRateCount,
	toPublicUser,
	touchUserSession,
} from "./db.ts";
import type { PublicUser } from "./db.ts";

/** URL-safe random token (32 bytes = 43 characters). */
export function randomToken(bytes = 32): string {
	const data = new Uint8Array(bytes);
	crypto.getRandomValues(data);
	let binary = "";
	for (const byte of data) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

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

export type UserAuth = {
	sessionId: number;
	user: PublicUser;
};

/** Signed-in user from `Authorization: Bearer <token>`. Only the SHA-256 hash of the token is stored. */
export async function requireUser(request: Request): Promise<UserAuth> {
	const header = request.headers.get("authorization") ?? "";
	if (!header.startsWith("Bearer ")) {
		throw new ApiError(401, "auth_required", "Please sign in first");
	}
	const token = header.slice(7).trim();
	if (token.length < 24 || token.length > 200) {
		throw new ApiError(
			401,
			"invalid_token",
			"Your session is invalid or has expired. Please sign in again.",
		);
	}

	const row = await findUserSession(await sha256Hex(token));
	if (!row) {
		throw new ApiError(
			401,
			"invalid_token",
			"Your session is invalid or has expired. Please sign in again.",
		);
	}
	if (!Number.isFinite(Date.parse(row.expires_at)) || Date.parse(row.expires_at) <= Date.now()) {
		await deleteUserSession(row.session_id);
		throw new ApiError(401, "invalid_token", "Your session has expired. Please sign in again.");
	}

	await touchUserSession(row.session_id, new Date().toISOString());
	return {
		sessionId: row.session_id,
		user: toPublicUser(row),
	};
}
