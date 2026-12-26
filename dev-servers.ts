import { get } from "node:http";
import type { LocalServer } from "./protocol.ts";

// Where development servers start by default, with the next few ports most of them move on to when one is taken.
// Asking only these leaves databases and other programs on this device alone.
const usual = [
	...[3000, 3001, 3002, 3003, 3030, 3333], // Next.js, Remix, Express, Rails, Docusaurus
	...[4000, 4173, 4200, 4321, 5000, 5001], // Phoenix, Vite preview, Angular, Astro, Flask, .NET
	...[5173, 5174, 5175, 5176, 5500, 6006], // Vite, Live Server, Storybook
	...[8000, 8001, 8080, 8081, 8888, 9000], // Django, http.server, webpack, Jupyter
	...[1234, 1313, 1420], // Parcel, Hugo, Tauri
];
const patience = 1000;
const enough = 64 * 1024;

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'" };

function titleOf(html: string) {
	const title = /<title[^>]*>([^<]*)/i.exec(html)?.[1] ?? "";
	return title
		.replace(/&(#?\w+);/g, (all, name) => entities[name.toLowerCase()] ?? all)
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 100);
}

/** Asks one port for its front page. Only a web page counts: an API or a refusal is nothing to open. */
function ask(port: number): Promise<LocalServer | undefined> {
	return new Promise((resolve) => {
		const url = `http://localhost:${port}/`;
		// Node tries both 127.0.0.1 and ::1, where Vite listens on Windows. A closed port is refused only after seconds there.
		const request = get(url, { headers: { accept: "text/html" }, agent: false }, (response) => {
			const status = response.statusCode ?? 0;
			const html = /^text\/html/i.test(response.headers["content-type"] ?? "");
			const moved = status >= 300 && status < 400;
			if (status === 401 || status === 403 || (!html && !moved)) return done(undefined);
			if (moved) return done({ url, title: "" });
			let text = "";
			response.setEncoding("utf8");
			response.on("data", (part: string) => {
				text += part;
				if (text.length > enough || /<\/title>/i.test(text)) done({ url, title: titleOf(text) });
			});
			response.on("end", () => done({ url, title: titleOf(text) }));
			response.on("error", () => done(undefined));
		});
		const timer = setTimeout(() => done(undefined), patience);
		function done(found: LocalServer | undefined) {
			clearTimeout(timer);
			resolve(found);
			request.destroy();
		}
		request.on("error", () => done(undefined));
	});
}

/** The development servers running on this device, by port. */
export async function devServers(ports: readonly number[] = usual): Promise<LocalServer[]> {
	const found = await Promise.all(ports.map(ask));
	return found.filter((server) => server !== undefined);
}
