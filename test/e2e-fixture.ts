import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { TEST_MODEL_PROVIDER, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { type Browser, chromium, type Page } from "playwright";
import { localServer, pluginRoot, upgradeFixture } from "./plugin-root.ts";
import { session, signIn } from "./session.ts";

export async function ask(page: Page, message: string, reply: string) {
	await page.getByRole("textbox", { name: "Message", exact: true }).fill(message);
	await page.getByRole("button", { name: "Send", exact: true }).click();
	await page.getByText(reply, { exact: true }).waitFor();
}
export async function waitForFit(page: Page) {
	await page.waitForFunction(() => {
		const image = document.querySelector<HTMLImageElement>('img[alt="Browser page"]');
		const stage = image?.parentElement?.parentElement?.parentElement;
		return (
			stage &&
			image &&
			stage.clientWidth > 0 &&
			image.naturalWidth === stage.clientWidth &&
			image.naturalHeight === stage.clientHeight
		);
	});
}
type Fixture = {
	page: Page;
	browser: Browser;
	url: string;
	site: { loads: number; probes: number; broken: boolean; offline: boolean; nextReview: () => Promise<unknown> };
	restart: () => Promise<Page>;
};
const selection = process.env.PI_BROWSER_SCENARIOS?.split(",").map((name) => name.trim());
const registered = new Set<string>();
export function validateSelection() {
	for (const name of selection ?? [])
		if (!registered.has(name))
			throw new Error(`Unknown scenario "${name}". Choose from ${[...registered].join(", ")}`);
}

async function evidence(name: string, page: Page | undefined, errors: string[], reason: unknown) {
	const directory = resolve("shots", "failures");
	await mkdir(directory, { recursive: true });
	const folder = await mkdtemp(join(directory, `${name}-`));
	console.error("Failure evidence", folder);
	// No Playwright storage state, authenticated URLs, network trace or chat screenshots.
	const pane = page?.locator("[data-browser-pane]");
	const details = await pane
		?.evaluate(
			(el) => ({
				width: el.clientWidth,
				height: el.clientHeight,
				dialog: el.querySelector("dialog[open]")?.getAttribute("aria-label"),
				focus: document.activeElement?.getAttribute("aria-label"),
				frames: Array.from(el.querySelectorAll('img[alt="Browser page"],img[alt="Reference page"]'), (node) => {
					const img = node as HTMLImageElement;
					return [img.alt, img.naturalWidth, img.naturalHeight];
				}),
			}),
			undefined,
			{ timeout: 1500 },
		)
		.catch(() => undefined);
	const message = String(reason)
		.split("\n")[0]
		.replace(/https?:\/\/\S+/g, "[url]")
		.slice(0, 300);
	const location =
		reason instanceof Error ? reason.stack?.match(/(?:e2e|scenarios|e2e-fixture)\.ts:\d+:\d+/)?.[0] : undefined;
	await writeFile(
		join(folder, "failure.json.log"),
		JSON.stringify({ name, message, location, errors, details }, null, 2),
	);
	if (details) await pane?.screenshot({ path: join(folder, "pane.png"), animations: "disabled", timeout: 3000 });
	if (details?.dialog)
		await pane
			?.locator("dialog[open]")
			.last()
			.screenshot({ path: join(folder, "dialog.png"), animations: "disabled", timeout: 3000 });
}

export function scenario(name: string, work: (fixture: Fixture) => Promise<void>) {
	assert.ok(!registered.has(name));
	registered.add(name);
	if (selection && !selection.includes(name)) return;
	it(name, async (t) => {
		const site = {
			loads: 0,
			probes: 0,
			broken: false,
			offline: false,
			nextReview: () => once(web, "review", { signal: AbortSignal.timeout(10000) }),
		};
		const web = createServer((request, response) => {
			if (site.offline) {
				response.destroy();
				return;
			}
			if (request.url === "/probe") {
				site.probes++;
				response.setHeader("Content-Type", "application/json");
				response.end(JSON.stringify({ state: { name: "ready", password: "hidden-value" } }));
				return;
			}
			if (request.url === "/review") {
				site.loads++;
				web.emit("review");
			}
			response.setHeader("Content-Type", "text/html");
			response.end(
				`<!doctype html><title>Fixture</title><a id="hero" style="position:fixed;inset:0;background:#0ae" href="/review">Review this</a>${site.broken ? '<div style="position:fixed;top:0;left:0;width:700px;height:50px;background:#c00"></div><script>console.error("menu failed")</script>' : ""}`,
			);
		});
		web.listen(0, "127.0.0.1");
		await once(web, "listening");
		t.after(() => web[Symbol.asyncDispose]());
		const address = web.address();
		assert.ok(address && typeof address !== "string");
		const url = `http://127.0.0.1:${address.port}`;
		const root = await pluginRoot(t);
		const plugins = [name === "installation" ? await upgradeFixture(t, root) : root, TEST_MODEL_PROVIDER];
		if (name === "theme" && process.env.PI_BROWSER_THEME_ROOT)
			plugins.push(resolve(process.env.PI_BROWSER_THEME_ROOT));
		let server: TestServer | undefined;
		let browser: Browser | undefined;
		let page: Page | undefined;
		const errors: string[] = [];
		function healthy() {
			assert.deepEqual(server?.errors, []);
			assert.deepEqual(server?.pageErrors, []);
			assert.deepEqual(errors, []);
		}
		try {
			server = await testServer({ ...localServer, plugins, idleMs: 60000 }, context);
			browser = await chromium.launch({ channel: "chromium" });
			let { token, path } = await session(server, url);
			const connect = async (host: TestServer, client: Browser) => {
				const origin = `http://127.0.0.1:${host.port}`;
				const current = await client.newPage({
					viewport: { width: 1600, height: 1000 },
					storageState: {
						cookies: [],
						origins: [{ origin, localStorage: [{ name: SIGN_IN_STORAGE, value: token }] }],
					},
				});
				page = current;
				current.setDefaultTimeout(15000);
				current.on("pageerror", (error) => errors.push(`page: ${error.name}`));
				current.on("console", (message) => {
					if (message.type() === "error") {
						const { lineNumber, columnNumber } = message.location();
						errors.push(`console error at ${lineNumber}:${columnNumber}`);
					}
				});
				current.on("response", (response) => {
					if (response.status() >= 500) errors.push(`HTTP ${response.status()}`);
				});
				await current.goto(origin + path, { timeout: 40000 });
				return current;
			};
			page = await connect(server, browser);
			await ask(page, "Open the fixture", "Navigation complete");
			await page.getByRole("tab", { name: "Browser" }).waitFor();
			await waitForFit(page);
			const restart = async () => {
				healthy();
				const route = new URL(page!.url());
				path = route.pathname + route.search + route.hash;
				await page!.close();
				server = await server!.restart(context);
				token = await signIn(server);
				return connect(server, browser!);
			};
			await work({ page, browser, url, site, restart });
			healthy();
		} catch (reason) {
			if (server)
				errors.push(`server errors: ${server.errors.length}, reported page errors: ${server.pageErrors.length}`);
			await evidence(name, page, errors, reason).catch((error) =>
				console.error("Artifact capture failed", String(error).split("\n")[0]),
			);
			throw reason;
		} finally {
			try {
				await browser?.close();
			} finally {
				await server?.close(context);
			}
		}
	});
}
