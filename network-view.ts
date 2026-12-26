import type { NetworkDetail, RequestTiming } from "./protocol.ts";

export function timingRows(t?: RequestTiming) {
	if (!t) return [];
	return Object.entries({
		DNS: t.dns,
		"Connect (incl. TLS)": t.connect,
		"Request to first byte": t.wait,
		Download: t.download,
		"Time to first byte": t.firstByte,
		Total: t.total,
	}).filter((row): row is [string, number] => row[1] !== undefined);
}

// Only use the filtered preview. Never request the original headers or body for export.
export function curlCommand(detail: NetworkDetail) {
	const { method, url, request, payload } = detail;
	if (!/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(method) || !URL.canParse(url)) return;
	const target = new URL(url);
	if (!/^https?:$/.test(target.protocol)) return;
	const quote = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;
	const args = ["curl -q --globoff", method === "HEAD" ? "--head" : `--request ${method}`];
	for (const key of ["accept", "content-type"]) {
		const value = request[key];
		if (value && !/[\r\n]/.test(value)) args.push(`--header ${quote(`${key}: ${value}`)}`);
	}
	if (method !== "GET" && method !== "HEAD" && payload !== "No body") {
		try {
			const data = JSON.parse(payload);
			const body = /application\/x-www-form-urlencoded/i.test(request["content-type"] ?? "")
				? new URLSearchParams(data).toString()
				: JSON.stringify(data);
			args.push(`--data-raw ${quote(body)}`);
		} catch {
			return;
		}
	}
	return [...args, "--url", quote(target.origin + target.pathname)].join(" ");
}
