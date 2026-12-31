// Inspect uploaded app packages (zip / dmg / pkg) without executing them.
// Everything here is defensive: limits on entry counts, sizes and parse depth.

export type PackageInspection = {
	format: "zip" | "dmg" | "pkg" | "unknown";
	valid: boolean;
	fileCount: number;
	files: string[];
	totalUncompressedBytes: number;
	bundleName: string;
	bundleVersion: string;
	bundleId: string;
	executable: string;
	flags: string[];
};

const MAX_LISTED_FILES = 40;
const MAX_ENTRIES = 5000;
const MAX_TOTAL_UNCOMPRESSED = 250 * 1024 * 1024;
const MAX_ZIP_RATIO = 60;
const MAX_PLIST_BYTES = 128 * 1024;

type ZipEntry = {
	name: string;
	method: number;
	compSize: number;
	uncompSize: number;
	localOffset: number;
};

function u16(bytes: Uint8Array, offset: number): number {
	return bytes[offset] | (bytes[offset + 1] << 8);
}

function u32(bytes: Uint8Array, offset: number): number {
	return (
		(bytes[offset] |
			(bytes[offset + 1] << 8) |
			(bytes[offset + 2] << 16) |
			(bytes[offset + 3] << 24)) >>>
		0
	);
}

function u64(bytes: Uint8Array, offset: number): number {
	return u32(bytes, offset + 4) * 0x100000000 + u32(bytes, offset);
}

function be16(bytes: Uint8Array, offset: number): number {
	return (bytes[offset] << 8) | bytes[offset + 1];
}

function be32(bytes: Uint8Array, offset: number): number {
	return (
		((bytes[offset] << 24) |
			(bytes[offset + 1] << 16) |
			(bytes[offset + 2] << 8) |
			bytes[offset + 3]) >>>
		0
	);
}

function be64(bytes: Uint8Array, offset: number): number {
	return be32(bytes, offset) * 0x100000000 + be32(bytes, offset + 4);
}

function readBe(bytes: Uint8Array, offset: number, size: number): number {
	let value = 0;
	for (let i = 0; i < size && i < 6; i += 1) {
		value = value * 256 + bytes[offset + i];
	}
	return value;
}

function decodeUtf8(bytes: Uint8Array): string {
	try {
		return new TextDecoder("utf-8").decode(bytes);
	} catch {
		return "";
	}
}

/**
 * Inflate with a hard output limit: stops reading as soon as the stream would
 * exceed `maxBytes`, so a tiny compressed "bomb" cannot exhaust Worker memory.
 */
async function inflateLimited(
	bytes: Uint8Array,
	format: string,
	maxBytes: number,
): Promise<Uint8Array | null> {
	try {
		const source = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(bytes);
				controller.close();
			},
		});
		const stream = source.pipeThrough(new DecompressionStream(format as unknown as "deflate"));
		const reader = stream.getReader();
		const chunks: Uint8Array[] = [];
		let total = 0;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value || value.length === 0) continue;
			total += value.length;
			if (total > maxBytes) {
				try {
					await reader.cancel();
				} catch {
					// ignore cancel errors
				}
				return null;
			}
			chunks.push(value);
		}
		const out = new Uint8Array(total);
		let offset = 0;
		for (const chunk of chunks) {
			out.set(chunk, offset);
			offset += chunk.length;
		}
		return out;
	} catch {
		return null;
	}
}

function readZipEntries(bytes: Uint8Array): { entries: ZipEntry[]; ok: boolean } {
	const len = bytes.length;
	if (len < 22) return { entries: [], ok: false };
	const minPos = Math.max(0, len - 22 - 65535);
	let eocd = -1;
	for (let i = len - 22; i >= minPos; i -= 1) {
		if (
			bytes[i] === 0x50 &&
			bytes[i + 1] === 0x4b &&
			bytes[i + 2] === 0x05 &&
			bytes[i + 3] === 0x06
		) {
			eocd = i;
			break;
		}
	}
	if (eocd === -1) return { entries: [], ok: false };

	let total = u16(bytes, eocd + 10);
	let cdOffset = u32(bytes, eocd + 16);
	if (total === 0xffff || cdOffset === 0xffffffff) {
		const locator = eocd - 20;
		if (locator >= 0 && u32(bytes, locator) === 0x07064b50) {
			const z64 = u64(bytes, locator + 8);
			if (z64 + 56 <= len && u32(bytes, z64) === 0x06064b50) {
				total = u64(bytes, z64 + 32);
				cdOffset = u64(bytes, z64 + 48);
			}
		}
	}

	const entries: ZipEntry[] = [];
	let pos = cdOffset;
	const count = Math.min(total, MAX_ENTRIES);
	for (let i = 0; i < count && pos + 46 <= len; i += 1) {
		if (u32(bytes, pos) !== 0x02014b50) break;
		const method = u16(bytes, pos + 10);
		let compSize = u32(bytes, pos + 20);
		let uncompSize = u32(bytes, pos + 24);
		const nameLen = u16(bytes, pos + 28);
		const extraLen = u16(bytes, pos + 30);
		const commentLen = u16(bytes, pos + 32);
		let localOffset = u32(bytes, pos + 42);
		if (pos + 46 + nameLen > len) break;
		const name = decodeUtf8(bytes.subarray(pos + 46, pos + 46 + nameLen));

		if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) {
			let e = pos + 46 + nameLen;
			const eEnd = Math.min(len, e + extraLen);
			while (e + 4 <= eEnd) {
				const id = u16(bytes, e);
				const size = u16(bytes, e + 2);
				if (id === 0x0001) {
					let p = e + 4;
					const limit = e + 4 + size;
					if (uncompSize === 0xffffffff && p + 8 <= limit) {
						uncompSize = u64(bytes, p);
						p += 8;
					}
					if (compSize === 0xffffffff && p + 8 <= limit) {
						compSize = u64(bytes, p);
						p += 8;
					}
					if (localOffset === 0xffffffff && p + 8 <= limit) {
						localOffset = u64(bytes, p);
					}
					break;
				}
				e += 4 + size;
			}
		}

		entries.push({ name, method, compSize, uncompSize, localOffset });
		pos += 46 + nameLen + extraLen + commentLen;
	}
	return { entries, ok: entries.length > 0 || total === 0 };
}

async function readZipEntry(
	bytes: Uint8Array,
	entry: ZipEntry,
	maxBytes: number,
): Promise<Uint8Array | null> {
	const o = entry.localOffset;
	if (o + 30 > bytes.length || u32(bytes, o) !== 0x04034b50) return null;
	const nameLen = u16(bytes, o + 26);
	const extraLen = u16(bytes, o + 28);
	const start = o + 30 + nameLen + extraLen;
	const end = start + entry.compSize;
	if (end > bytes.length) return null;
	const data = bytes.subarray(start, end);
	if (entry.method === 0) {
		return data.length > maxBytes ? data.subarray(0, maxBytes) : data;
	}
	if (entry.method === 8) {
		if (entry.compSize > 256 * 1024) return null;
		return await inflateLimited(data, "deflate-raw", maxBytes);
	}
	return null;
}

// ---------- plist (XML and binary) ----------

function decodeXmlEntities(value: string): string {
	return value
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, "&");
}

function xmlPlistValue(xml: string, key: string): string {
	const match = xml.match(new RegExp(`<key>${key}</key>\\s*<string>([\\s\\S]*?)</string>`));
	return match ? decodeXmlEntities(match[1].trim()) : "";
}

function readBinaryPlist(bytes: Uint8Array): Record<string, unknown> | null {
	if (bytes.length < 40) return null;
	const trailer = bytes.length - 32;
	const offsetIntSize = bytes[trailer + 6];
	const objectRefSize = bytes[trailer + 7];
	const numObjects = be64(bytes, trailer + 8);
	const topObject = be64(bytes, trailer + 16);
	const offsetTableOffset = be64(bytes, trailer + 24);
	if (
		offsetIntSize < 1 ||
		offsetIntSize > 8 ||
		objectRefSize < 1 ||
		objectRefSize > 8 ||
		numObjects < 1 ||
		numObjects > 200000 ||
		offsetTableOffset >= bytes.length ||
		topObject >= numObjects
	) {
		return null;
	}
	const offsets: number[] = [];
	for (let i = 0; i < numObjects; i += 1) {
		const o = offsetTableOffset + i * offsetIntSize;
		if (o + offsetIntSize > bytes.length) return null;
		offsets.push(readBe(bytes, o, offsetIntSize));
	}

	const readLength = (info: number, pos: number): { len: number; next: number } | null => {
		if (info !== 0x0f) return { len: info, next: pos };
		if (pos >= bytes.length) return null;
		const marker = bytes[pos];
		if ((marker & 0xf0) !== 0x10) return null;
		const size = 1 << (marker & 0x0f);
		if (pos + 1 + size > bytes.length) return null;
		return { len: readBe(bytes, pos + 1, size), next: pos + 1 + size };
	};

	const parseObject = (index: number, depth: number): unknown => {
		if (index >= offsets.length || depth > 24) return undefined;
		const pos = offsets[index];
		if (pos >= bytes.length) return undefined;
		const marker = bytes[pos];
		const type = marker >> 4;
		const info = marker & 0x0f;
		const p = pos + 1;
		if (type === 0x0) return info === 0x08 ? false : info === 0x09 ? true : null;
		if (type === 0x1) {
			const size = 1 << info;
			if (p + size > bytes.length) return 0;
			return readBe(bytes, p, size);
		}
		if (type === 0x2) {
			const size = 1 << info;
			if (p + size > bytes.length) return 0;
			if (size === 4) {
				const buffer = new DataView(bytes.buffer, bytes.byteOffset + p, 4);
				return buffer.getFloat32(0, false);
			}
			if (size === 8) {
				const buffer = new DataView(bytes.buffer, bytes.byteOffset + p, 8);
				return buffer.getFloat64(0, false);
			}
			return 0;
		}
		if (type === 0x4) {
			const l = readLength(info, p);
			return l ? bytes.subarray(l.next, l.next + l.len) : null;
		}
		if (type === 0x5 || type === 0x6) {
			const l = readLength(info, p);
			if (!l) return "";
			if (type === 0x5) {
				return decodeUtf8(bytes.subarray(l.next, l.next + l.len));
			}
			let out = "";
			for (let i = 0; i < l.len; i += 1) {
				const c = l.next + i * 2;
				if (c + 2 > bytes.length) break;
				out += String.fromCharCode(be16(bytes, c));
			}
			return out;
		}
		if (type === 0xa) {
			const l = readLength(info, p);
			if (!l) return [];
			const arr: unknown[] = [];
			for (let i = 0; i < l.len && i < 500; i += 1) {
				const refPos = l.next + i * objectRefSize;
				if (refPos + objectRefSize > bytes.length) break;
				arr.push(parseObject(readBe(bytes, refPos, objectRefSize), depth + 1));
			}
			return arr;
		}
		if (type === 0xd) {
			const l = readLength(info, p);
			if (!l) return {};
			const dict: Record<string, unknown> = {};
			for (let i = 0; i < l.len && i < 500; i += 1) {
				const keyPos = l.next + i * objectRefSize;
				const valPos = l.next + (l.len + i) * objectRefSize;
				if (valPos + objectRefSize > bytes.length) break;
				const key = parseObject(readBe(bytes, keyPos, objectRefSize), depth + 1);
				if (typeof key !== "string") continue;
				dict[key] = parseObject(readBe(bytes, valPos, objectRefSize), depth + 1);
			}
			return dict;
		}
		return undefined;
	};

	const top = parseObject(topObject, 0);
	return top && typeof top === "object" && !Array.isArray(top)
		? (top as Record<string, unknown>)
		: null;
}

type NamedEntry = { name: string };

/**
 * Pick the main app bundle's Info.plist: skip frameworks/plugins/helpers/macOS metadata
 * and prefer the shallowest path so embedded frameworks (e.g. Sparkle) are not mistaken
 * for the app itself.
 */
function pickMainInfoPlist<T extends NamedEntry>(entries: T[]): T | null {
	const skip =
		/__MACOSX|\/Frameworks\/|\/PlugIns\/|\/XPCServices\/|\/Helpers\/|\/_CodeSignature\//i;
	const candidates = entries.filter(
		(entry) => /(^|\/)Info\.plist$/i.test(entry.name) && !skip.test(entry.name),
	);
	if (candidates.length === 0) return null;
	candidates.sort((a, b) => {
		const da = (a.name.match(/\//g) || []).length;
		const db = (b.name.match(/\//g) || []).length;
		const appA = /\.app\/Contents\/Info\.plist$/i.test(a.name) ? 0 : 1;
		const appB = /\.app\/Contents\/Info\.plist$/i.test(b.name) ? 0 : 1;
		return appA - appB || da - db;
	});
	return candidates[0];
}

function extractPlistInfo(content: Uint8Array): {
	name: string;
	version: string;
	bundleId: string;
	executable: string;
} {
	let dict: Record<string, unknown> | null = null;
	if (
		content.length >= 8 &&
		content[0] === 0x62 &&
		content[1] === 0x70 &&
		content[2] === 0x6c &&
		content[3] === 0x69 &&
		content[4] === 0x73 &&
		content[5] === 0x74
	) {
		dict = readBinaryPlist(content);
	}
	if (dict) {
		const pick = (...keys: string[]): string => {
			for (const key of keys) {
				const value = dict?.[key];
				if (typeof value === "string" && value.trim()) return value.trim().slice(0, 120);
			}
			return "";
		};
		return {
			name: pick("CFBundleDisplayName", "CFBundleName"),
			version: pick("CFBundleShortVersionString", "CFBundleVersion"),
			bundleId: pick("CFBundleIdentifier"),
			executable: pick("CFBundleExecutable"),
		};
	}
	const xml = decodeUtf8(content);
	return {
		name: xmlPlistValue(xml, "CFBundleDisplayName") || xmlPlistValue(xml, "CFBundleName"),
		version:
			xmlPlistValue(xml, "CFBundleShortVersionString") || xmlPlistValue(xml, "CFBundleVersion"),
		bundleId: xmlPlistValue(xml, "CFBundleIdentifier"),
		executable: xmlPlistValue(xml, "CFBundleExecutable"),
	};
}

// ---------- dmg / pkg ----------

function looksLikeDmg(bytes: Uint8Array): boolean {
	if (bytes.length < 512) return false;
	const t = bytes.length - 512;
	// UDIF trailer signature "koly" at the start of the final 512-byte block.
	return (
		bytes[t] === 0x6b && bytes[t + 1] === 0x6f && bytes[t + 2] === 0x6c && bytes[t + 3] === 0x79
	);
}

async function inspectPkg(bytes: Uint8Array): Promise<{ valid: boolean; files: string[] }> {
	if (
		bytes.length < 28 ||
		bytes[0] !== 0x78 ||
		bytes[1] !== 0x61 ||
		bytes[2] !== 0x72 ||
		bytes[3] !== 0x21
	) {
		return { valid: false, files: [] };
	}
	const headerSize = be16(bytes, 4);
	const tocCompressed = be64(bytes, 8);
	if (
		tocCompressed <= 0 ||
		tocCompressed > 4 * 1024 * 1024 ||
		headerSize + tocCompressed > bytes.length
	) {
		return { valid: true, files: [] };
	}
	const tocBytes = bytes.subarray(headerSize, headerSize + tocCompressed);
	const inflated = await inflateLimited(tocBytes, "deflate", 2 * 1024 * 1024);
	if (!inflated) return { valid: true, files: [] };
	const xml = decodeUtf8(inflated);
	const files: string[] = [];
	for (const match of xml.matchAll(/<name>([^<]{1,200})<\/name>/g)) {
		files.push(decodeXmlEntities(match[1]));
		if (files.length >= MAX_LISTED_FILES) break;
	}
	return { valid: true, files };
}

/** Inspect an uploaded package (never executes it). */
export async function inspectPackage(bytes: Uint8Array, ext: string): Promise<PackageInspection> {
	const base: PackageInspection = {
		format: "unknown",
		valid: false,
		fileCount: 0,
		files: [],
		totalUncompressedBytes: 0,
		bundleName: "",
		bundleVersion: "",
		bundleId: "",
		executable: "",
		flags: [],
	};

	const isZipMagic =
		bytes.length >= 4 &&
		bytes[0] === 0x50 &&
		bytes[1] === 0x4b &&
		(bytes[2] === 0x03 || bytes[2] === 0x05);
	const isXarMagic =
		bytes.length >= 4 &&
		bytes[0] === 0x78 &&
		bytes[1] === 0x61 &&
		bytes[2] === 0x72 &&
		bytes[3] === 0x21;

	if (ext === "dmg" || looksLikeDmg(bytes)) {
		base.format = "dmg";
		base.valid = looksLikeDmg(bytes);
		if (!base.valid) base.flags.push("invalid_package");
		return base;
	}

	if (ext === "pkg" || isXarMagic) {
		base.format = "pkg";
		const result = await inspectPkg(bytes);
		base.valid = result.valid;
		base.files = result.files;
		base.fileCount = result.files.length;
		if (!base.valid) base.flags.push("invalid_package");
		return base;
	}

	if (ext === "zip" || isZipMagic) {
		base.format = "zip";
		const { entries, ok } = readZipEntries(bytes);
		base.valid = ok;
		if (!ok) {
			base.flags.push("invalid_package");
			return base;
		}
		base.fileCount = entries.length;
		base.files = entries.slice(0, MAX_LISTED_FILES).map((entry) => entry.name);
		let total = 0;
		for (const entry of entries) total += entry.uncompSize;
		base.totalUncompressedBytes = total;
		if (entries.length === 0) base.flags.push("empty_archive");
		if (
			total > MAX_TOTAL_UNCOMPRESSED ||
			(bytes.length > 0 && total > 50 * 1024 * 1024 && total / bytes.length > MAX_ZIP_RATIO)
		) {
			base.flags.push("zip_bomb");
		}

		const hasBundle = entries.some((entry) => /\.app\//i.test(entry.name));
		const hasExecutable = entries.some((entry) => {
			if (/\.app\//i.test(entry.name)) return true;
			if (/\/(MacOS|bin)\//.test(entry.name)) return true;
			const baseName = entry.name.split("/").pop() || "";
			if (/\.(command|sh|scpt|workflow|app|dmg|pkg)$/i.test(baseName)) return true;
			if (baseName && !/\.[a-z0-9]{1,8}$/i.test(baseName)) return true;
			return false;
		});
		if (entries.length > 0 && !hasExecutable) base.flags.push("no_executable");

		const plistEntry = pickMainInfoPlist(entries);
		if (plistEntry) {
			const raw = await readZipEntry(bytes, plistEntry, MAX_PLIST_BYTES);
			if (raw) {
				const info = extractPlistInfo(raw);
				base.bundleName = info.name;
				base.bundleVersion = info.version;
				base.bundleId = info.bundleId;
				base.executable = info.executable;
			}
		}
		if (!hasBundle && !plistEntry) base.flags.push("no_app_bundle");
		return base;
	}

	base.flags.push("invalid_package");
	return base;
}

// ---------- Remote inspection for external download links (Option B: GitHub Releases) ----------

/** Packages hosted outside Workers KV may be up to 1 GB. */
export const MAX_REMOTE_PACKAGE_BYTES = 1024 * 1024 * 1024;
const REMOTE_MAX_BYTES_READ = 2 * 1024 * 1024;
const REMOTE_TIMEOUT_MS = 8000;
const REMOTE_MAX_REDIRECTS = 5;

/** Only trusted code-hosting/CDN hosts are accepted for external download links. */
export function isAllowedDownloadHost(hostname: string): boolean {
	const host = String(hostname || "").toLowerCase();
	return (
		host === "github.com" ||
		host === "www.github.com" ||
		host === "objects.githubusercontent.com" ||
		host === "release-assets.githubusercontent.com" ||
		host === "raw.githubusercontent.com"
	);
}

export type RemoteInspectionResult =
	| { ok: true; packageInfo: PackageInspection; size: number; finalUrl: string }
	| { ok: false; code: string; message: string };

function remoteFail(code: string, message: string): RemoteInspectionResult {
	return { ok: false, code, message };
}

type RemoteTarget = { url: string; res: Response } | { error: RemoteInspectionResult };

async function remoteRequest(
	url: string,
	init: { method: "HEAD" | "GET"; headers?: Record<string, string> },
): Promise<RemoteTarget> {
	let current = url;
	for (let hop = 0; hop <= REMOTE_MAX_REDIRECTS; hop += 1) {
		let parsed: URL;
		try {
			parsed = new URL(current);
		} catch {
			return { error: remoteFail("download_link_invalid", "Download link is not a valid URL") };
		}
		if (parsed.protocol !== "https:" || !isAllowedDownloadHost(parsed.hostname)) {
			return {
				error: remoteFail(
					"download_host_not_allowed",
					"Download links must be GitHub Releases links (github.com)",
				),
			};
		}
		let res: Response;
		try {
			res = await fetch(parsed.toString(), {
				method: init.method,
				headers: init.headers,
				redirect: "manual",
				signal: AbortSignal.timeout(REMOTE_TIMEOUT_MS),
			});
		} catch {
			return {
				error: remoteFail(
					"download_link_unreachable",
					"Could not reach the download link. Make sure it is a direct https file link.",
				),
			};
		}
		if (res.status >= 300 && res.status < 400) {
			const location = res.headers.get("location");
			res.body?.cancel().catch(() => undefined);
			if (!location) {
				return {
					error: remoteFail("download_link_unreachable", "Download link redirect is broken"),
				};
			}
			try {
				current = new URL(location, parsed).toString();
			} catch {
				return { error: remoteFail("download_link_invalid", "Download link redirect is invalid") };
			}
			continue;
		}
		return { url: parsed.toString(), res };
	}
	return {
		error: remoteFail("download_link_unreachable", "Too many redirects on the download link"),
	};
}

async function remoteRange(url: string, start: number, end: number): Promise<Uint8Array | null> {
	if (end < start || end - start + 1 > REMOTE_MAX_BYTES_READ) return null;
	const target = await remoteRequest(url, {
		method: "GET",
		headers: { range: `bytes=${start}-${end}` },
	});
	if ("error" in target) return null;
	const res = target.res;
	if (res.status !== 206 && res.status !== 200) {
		res.body?.cancel().catch(() => undefined);
		return null;
	}
	try {
		const buffer = await res.arrayBuffer();
		if (buffer.byteLength > REMOTE_MAX_BYTES_READ) return null;
		return new Uint8Array(buffer);
	} catch {
		return null;
	}
}

function remoteExt(url: string, contentType: string): "zip" | "dmg" | "pkg" | null {
	let pathname = "";
	try {
		pathname = new URL(url).pathname.toLowerCase();
	} catch {
		// ignore
	}
	if (pathname.endsWith(".zip")) return "zip";
	if (pathname.endsWith(".dmg")) return "dmg";
	if (pathname.endsWith(".pkg")) return "pkg";
	if (contentType.includes("zip")) return "zip";
	if (contentType.includes("x-apple-diskimage")) return "dmg";
	if (contentType.includes("x-xar") || contentType.includes("x-newton-compatible-pkg"))
		return "pkg";
	return null;
}

/** Parse a ZIP central directory held in its own buffer (offsets inside entries stay absolute). */
function parseCentralDirectory(cd: Uint8Array): ZipEntry[] {
	const entries: ZipEntry[] = [];
	let pos = 0;
	const len = cd.length;
	for (let i = 0; i < MAX_ENTRIES && pos + 46 <= len; i += 1) {
		if (u32(cd, pos) !== 0x02014b50) break;
		const method = u16(cd, pos + 10);
		const compSize = u32(cd, pos + 20);
		const uncompSize = u32(cd, pos + 24);
		const nameLen = u16(cd, pos + 28);
		const extraLen = u16(cd, pos + 30);
		const commentLen = u16(cd, pos + 32);
		const localOffset = u32(cd, pos + 42);
		if (pos + 46 + nameLen > len) break;
		const name = decodeUtf8(cd.subarray(pos + 46, pos + 46 + nameLen));
		entries.push({ name, method, compSize, uncompSize, localOffset });
		pos += 46 + nameLen + extraLen + commentLen;
	}
	return entries;
}

async function inspectRemoteZip(url: string, size: number): Promise<PackageInspection> {
	const base: PackageInspection = {
		format: "zip",
		valid: false,
		fileCount: 0,
		files: [],
		totalUncompressedBytes: 0,
		bundleName: "",
		bundleVersion: "",
		bundleId: "",
		executable: "",
		flags: [],
	};
	const tailLen = Math.min(size, 65557);
	const tail = await remoteRange(url, size - tailLen, size - 1);
	if (!tail) {
		base.flags.push("invalid_package");
		return base;
	}
	let eocd = -1;
	for (let i = tail.length - 22; i >= 0; i -= 1) {
		if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) {
			eocd = i;
			break;
		}
	}
	if (eocd === -1) {
		base.flags.push("invalid_package");
		return base;
	}
	const total = u16(tail, eocd + 10);
	const cdSize = u32(tail, eocd + 12);
	const cdOffset = u32(tail, eocd + 16);
	if (
		total === 0xffff ||
		cdSize === 0xffffffff ||
		cdOffset === 0xffffffff ||
		cdSize > 1024 * 1024
	) {
		// ZIP64 or unusually large directory: accept as valid, skip deep inspection.
		base.valid = true;
		return base;
	}
	const cd =
		cdSize > 0 ? await remoteRange(url, cdOffset, cdOffset + cdSize - 1) : new Uint8Array(0);
	if (!cd) {
		base.flags.push("invalid_package");
		return base;
	}
	const entries = parseCentralDirectory(cd);
	base.valid = entries.length > 0 || total === 0;
	if (!base.valid) {
		base.flags.push("invalid_package");
		return base;
	}
	base.fileCount = entries.length;
	base.files = entries.slice(0, MAX_LISTED_FILES).map((entry) => entry.name);
	let uncompressed = 0;
	for (const entry of entries) uncompressed += entry.uncompSize;
	base.totalUncompressedBytes = uncompressed;
	if (entries.length === 0) base.flags.push("empty_archive");
	if (
		uncompressed > MAX_TOTAL_UNCOMPRESSED ||
		(size > 0 && uncompressed > 50 * 1024 * 1024 && uncompressed / size > MAX_ZIP_RATIO)
	) {
		base.flags.push("zip_bomb");
	}
	const hasBundle = entries.some((entry) => /\.app\//i.test(entry.name));
	const hasExecutable = entries.some((entry) => {
		if (/\.app\//i.test(entry.name)) return true;
		if (/\/(MacOS|bin)\//.test(entry.name)) return true;
		const baseName = entry.name.split("/").pop() || "";
		if (/\.(command|sh|scpt|workflow|app|dmg|pkg)$/i.test(baseName)) return true;
		return baseName.length > 0 && !/\.[a-z0-9]{1,8}$/i.test(baseName);
	});
	if (entries.length > 0 && !hasExecutable) base.flags.push("no_executable");

	const plistEntry = pickMainInfoPlist(entries);
	if (plistEntry && plistEntry.compSize <= 256 * 1024) {
		const header = await remoteRange(url, plistEntry.localOffset, plistEntry.localOffset + 511);
		if (header && header.length >= 30 && u32(header, 0) === 0x04034b50) {
			const nameLen = u16(header, 26);
			const extraLen = u16(header, 28);
			const dataStart = plistEntry.localOffset + 30 + nameLen + extraLen;
			const raw = await remoteRange(url, dataStart, dataStart + plistEntry.compSize - 1);
			if (raw) {
				let content: Uint8Array | null = null;
				if (plistEntry.method === 0) content = raw.subarray(0, MAX_PLIST_BYTES);
				else if (plistEntry.method === 8)
					content = await inflateLimited(raw, "deflate-raw", MAX_PLIST_BYTES);
				if (content) {
					const info = extractPlistInfo(content);
					base.bundleName = info.name;
					base.bundleVersion = info.version;
					base.bundleId = info.bundleId;
					base.executable = info.executable;
				}
			}
		}
	}
	if (!hasBundle && !plistEntry) base.flags.push("no_app_bundle");
	return base;
}

async function inspectRemoteDmg(url: string, size: number): Promise<PackageInspection> {
	const base: PackageInspection = {
		format: "dmg",
		valid: false,
		fileCount: 0,
		files: [],
		totalUncompressedBytes: 0,
		bundleName: "",
		bundleVersion: "",
		bundleId: "",
		executable: "",
		flags: [],
	};
	if (size < 512) {
		base.flags.push("invalid_package");
		return base;
	}
	const tail = await remoteRange(url, size - 512, size - 1);
	base.valid = !!tail && looksLikeDmg(tail);
	if (!base.valid) base.flags.push("invalid_package");
	return base;
}

async function inspectRemotePkg(url: string): Promise<PackageInspection> {
	const base: PackageInspection = {
		format: "pkg",
		valid: false,
		fileCount: 0,
		files: [],
		totalUncompressedBytes: 0,
		bundleName: "",
		bundleVersion: "",
		bundleId: "",
		executable: "",
		flags: [],
	};
	const head = await remoteRange(url, 0, 65535);
	if (
		!head ||
		head.length < 28 ||
		head[0] !== 0x78 ||
		head[1] !== 0x61 ||
		head[2] !== 0x72 ||
		head[3] !== 0x21
	) {
		base.flags.push("invalid_package");
		return base;
	}
	base.valid = true;
	const headerSize = be16(head, 4);
	const tocCompressed = be64(head, 8);
	if (tocCompressed > 0 && headerSize + tocCompressed <= head.length) {
		const tocBytes = head.subarray(headerSize, headerSize + tocCompressed);
		const inflated = await inflateLimited(tocBytes, "deflate", 2 * 1024 * 1024);
		if (inflated) {
			const xml = decodeUtf8(inflated);
			for (const match of xml.matchAll(/<name>([^<]{1,200})<\/name>/g)) {
				base.files.push(decodeXmlEntities(match[1]));
				if (base.files.length >= MAX_LISTED_FILES) break;
			}
			base.fileCount = base.files.length;
		}
	}
	return base;
}

/**
 * Inspect a package hosted at an external https URL using small Range requests
 * (HEAD + a few KB/MB reads). Never downloads the whole file and never executes it.
 */
export async function inspectRemotePackage(url: string): Promise<RemoteInspectionResult> {
	let headTarget: RemoteTarget;
	try {
		const parsed = new URL(url);
		if (parsed.protocol !== "https:" || !isAllowedDownloadHost(parsed.hostname)) {
			return remoteFail(
				"download_host_not_allowed",
				"Download links must be GitHub Releases links (github.com)",
			);
		}
		headTarget = await remoteRequest(parsed.toString(), { method: "HEAD" });
	} catch {
		return remoteFail("download_link_invalid", "Download link is not a valid URL");
	}
	if ("error" in headTarget) return headTarget.error;
	const head = headTarget.res;
	if (head.status !== 200 && head.status !== 206) {
		head.body?.cancel().catch(() => undefined);
		return remoteFail(
			"download_link_unreachable",
			"Download link returned an error. Make sure the file exists and the link is public.",
		);
	}
	const contentType = (head.headers.get("content-type") ?? "").toLowerCase();
	let size = Number(head.headers.get("content-length") ?? "");
	const finalUrl = headTarget.url;
	head.body?.cancel().catch(() => undefined);

	if (contentType.includes("text/html")) {
		return remoteFail(
			"download_not_a_file",
			"This link is a web page, not a direct file. Paste the direct download URL (e.g. from GitHub Releases).",
		);
	}
	const ext = remoteExt(finalUrl, contentType);
	if (!ext) {
		return remoteFail(
			"download_file_type",
			"Download link must point directly to a .zip, .dmg or .pkg file",
		);
	}
	if (!Number.isFinite(size) || size <= 0) {
		// Fall back to a 1-byte range request to read the total size.
		const target = await remoteRequest(finalUrl, {
			method: "GET",
			headers: { range: "bytes=0-0" },
		});
		if ("error" in target) return target.error;
		const res = target.res;
		const fromRange = /bytes\s+0-0\/(\d+)/i.exec(res.headers.get("content-range") ?? "");
		size = fromRange ? Number(fromRange[1]) : Number(res.headers.get("content-length") ?? "");
		res.body?.cancel().catch(() => undefined);
	}
	if (!Number.isFinite(size) || size <= 0) {
		return remoteFail("download_link_unreachable", "Could not determine the file size of the link");
	}
	if (size > MAX_REMOTE_PACKAGE_BYTES) {
		return remoteFail("download_too_large", "Package must be 1 GB or smaller");
	}

	let packageInfo: PackageInspection;
	if (ext === "zip") packageInfo = await inspectRemoteZip(finalUrl, size);
	else if (ext === "dmg") packageInfo = await inspectRemoteDmg(finalUrl, size);
	else packageInfo = await inspectRemotePkg(finalUrl);
	return { ok: true, packageInfo, size, finalUrl };
}
