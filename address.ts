/** What a person typed, as a URL: a local server speaks HTTP, anything else HTTPS. */
export function toUrl(value: string) {
	if (/^(https?:\/\/|about:blank$)/i.test(value)) return value;
	return /^(localhost|127\.0\.0\.1|\[::1\])(?:[:/?#]|$)/i.test(value) ? `http://${value}` : `https://${value}`;
}

/** A URL as it is read in a narrow pane. HTTPS is the usual case, and HTTP is only left out for this device. */
export function shortUrl(url: string) {
	if (url === "about:blank") return "";
	return url
		.replace(/^https:\/\/|^http:\/\/(?=(?:localhost|127\.0\.0\.1|\[::1\])(?:[:/]|$))/, "")
		.replace(/^([^/?#]+)\/$/, "$1");
}

function isLoopback(host: string) {
	return /^(?:localhost|.+\.localhost|127(?:\.\d+){3}|\[::1\])$/i.test(host);
}

/**
 * The page's address if it leads to the same page in the browser this pane is shown in, whose host is `here`. A local
 * server's is on the machine Pi Roam runs on, which another device's own localhost is not.
 */
export function externalUrl(url: string | undefined, here: string) {
	if (!url || !URL.canParse(url)) return undefined;
	const { protocol, hostname } = new URL(url);
	if (protocol !== "http:" && protocol !== "https:") return undefined;
	return isLoopback(hostname) && !isLoopback(here) ? undefined : url;
}

const reasons: [RegExp, (host: string) => string][] = [
	[/ERR_CONNECTION_REFUSED/, (host) => `Nothing is running at ${host}. Start the server, then try again.`],
	[/ERR_NAME_NOT_RESOLVED/, (host) => `No site was found at ${host}. Check the address.`],
	[/ERR_INTERNET_DISCONNECTED/, () => "This device is offline."],
	[/ERR_CERT_|ERR_SSL_/, (host) => `The connection to ${host} is not secure, so the page was not opened.`],
	[/ERR_CONNECTION_TIMED_OUT|Timeout \d+ms exceeded/, (host) => `${host} took too long to answer.`],
];

/** Playwright's errors in a sentence, for the failures a page load meets. Any other keeps its own first line. */
export function readableError(error: string) {
	const text = error.replace(/^(?:\w*Error: )+/, "");
	const url = /https?:\/\/[^\s"]+/.exec(text)?.[0];
	if (url && URL.canParse(url)) {
		const reason = reasons.find(([pattern]) => pattern.test(text));
		if (reason) return reason[1](new URL(url).host);
	}
	return text.split("\n")[0];
}
