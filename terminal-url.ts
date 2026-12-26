/** Only explicit HTTP(S) loopback addresses or bare loopback hosts with a port. */
export function* localLinks(line: string) {
	const pattern =
		/(?:^|[\s"'(<{=])((?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#][^\s<>"'`\\]*)?)(?=$|[\s<>"'`)}\],;]|\.(?:\s|$))/gi;
	for (const match of line.matchAll(pattern)) {
		const start = match.index + match[0].length - match[1].length;
		let text = match[1].replace(/[.,;]+$/, "");
		if (text.endsWith(")") && !text.includes("(")) text = text.slice(0, -1);
		if (!/^https?:/i.test(text) && !/^(?:localhost|127\.0\.0\.1|\[::1\]):\d+/i.test(text)) continue;
		const url = /^https?:/i.test(text) ? text : `http://${text}`;
		if (URL.canParse(url) && new URL(url).port !== "0") yield { start, end: start + text.length, url };
	}
}
