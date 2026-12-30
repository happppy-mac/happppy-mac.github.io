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

		const plistEntry =
			entries.find(
				(entry) =>
					/(^|\/)(Contents\/)?Info\.plist$/i.test(entry.name) &&
					!/\/_CodeSignature\//.test(entry.name),
			) || entries.find((entry) => /Info\.plist$/i.test(entry.name));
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
