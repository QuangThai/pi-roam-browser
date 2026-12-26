import type { Request } from "playwright";
import type { NetworkDetail } from "./protocol.ts";

export function safeUrl(value: string) {
	if (!/^https?:\/\//i.test(value) || !URL.canParse(value)) return "[non-web URL]";
	const url = new URL(value);
	return url.origin + url.pathname;
}

const allowed = new Set([
	"accept",
	"content-type",
	"content-length",
	"cache-control",
	"content-encoding",
	"accept-encoding",
	"content-language",
	"vary",
	"date",
]);
function headers(values: Record<string, string>) {
	return Object.fromEntries(
		Object.entries(values)
			.filter(([key]) => allowed.has(key.toLowerCase()))
			.map(([k, v]) => [k, v.slice(0, 256)]),
	);
}
const secret =
	/password|passwd|passphrase|token|secret|api[-_]?key|auth|cookie|session|credential|signature|email|phone|credit|card|private|csrf|jwt|bearer|access[-_]?key|^pin$|^otp$/i;
function masked(value: unknown, depth = 0): unknown {
	if (depth > 6) return "[nested]";
	if (Array.isArray(value)) return value.slice(0, 30).map((v) => masked(v, depth + 1));
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value)
				.slice(0, 60)
				.map(([key, v]) => [key, secret.test(key) ? "[redacted]" : masked(v, depth + 1)]),
		);
	if (typeof value === "string") {
		if (/^https?:/i.test(value)) return safeUrl(value);
		if (/bearer\s|^[\w-]{24,}|@/i.test(value)) return "[redacted]";
		return value.slice(0, 500);
	}
	return value;
}
function parse(text: string, type: string) {
	if (!text) return "No body";
	if (text.length > 65536) return "Body too large";
	try {
		const value = type.includes("application/x-www-form-urlencoded")
			? Object.fromEntries(new URLSearchParams(text))
			: JSON.parse(text);
		if (typeof value !== "object" || !value) return "Scalar body hidden";
		return JSON.stringify(masked(value), null, 2).slice(0, 8192);
	} catch {
		return "Unsupported body";
	}
}
export async function networkDetail(request: Request): Promise<NetworkDetail> {
	const response = await request.response();
	const req = headers(request.headers());
	const res = headers(response?.headers() ?? {});
	const type = req["content-type"] ?? "";
	const payload = ["GET", "HEAD"].includes(request.method())
		? "No body"
		: /json|application\/x-www-form-urlencoded/i.test(type)
			? parse(request.postData() ?? "", type)
			: "Only JSON and form data are shown";
	let body = "No readable response";
	const size = Number(res["content-length"]);
	if (response && /json/i.test(res["content-type"] ?? "") && size > 0 && size <= 65536 && !res["content-encoding"]) {
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			const bytes = await Promise.race([
				response.body(),
				new Promise<null>((resolve) => {
					timer = setTimeout(() => resolve(null), 2500);
				}),
			]);
			if (bytes) body = parse(bytes.toString("utf8"), "json");
		} catch {
			body = "Response unavailable";
		} finally {
			clearTimeout(timer);
		}
	} else if (response) body = "Only uncompressed JSON with a known size up to 64 KiB is shown";
	return { request: req, response: res, payload, body };
}
