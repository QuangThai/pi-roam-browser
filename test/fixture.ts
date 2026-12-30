import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { chromium } from "playwright";
import { BrowserEngine } from "../engine.ts";
import type { Command, Scope } from "../protocol.ts";

export async function fixture(t: TestContext, idle?: number) {
	const requests: (string | undefined)[] = [];
	const root = await mkdtemp(join(tmpdir(), "pi-roam-browser-"));
	const folder = join(root, "project");
	await mkdir(folder);
	const engines: BrowserEngine[] = [];
	/** An engine over the same profiles, as after a restart. */
	function start() {
		const engine = new BrowserEngine(join(root, "profiles"), chromium, idle);
		engines.push(engine);
		return engine;
	}
	const engine = start();
	const server = createServer((req, res) => {
		requests.push(req.url);
		if (req.url === "/manual-test") res.setHeader("Set-Cookie", "sample=fixture; Max-Age=600; SameSite=Lax");
		if (req.url?.startsWith("/missing-asset")) {
			res.writeHead(404);
			res.end("missing");
			return;
		}
		if (req.url?.startsWith("/api?")) {
			res.setHeader("content-type", "application/json");
			res.setHeader("set-cookie", "private=hidden-cookie");
			res.end(JSON.stringify({ result: "received", user: { password: "hidden-pass", apiKey: "hidden-key" } }));
			return;
		}
		if (req.url === "/icon") {
			res.writeHead(200, { "content-type": "text/html" });
			res.end(
				`<!doctype html><title>Icon</title><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'%3E%3Crect width='16' height='16' fill='red'/%3E%3C/svg%3E">`,
			);
			return;
		}
		if (req.url === "/cached.js") {
			res.writeHead(200, { "content-type": "text/javascript", "cache-control": "max-age=3600" });
			res.end("window.cached = true");
			return;
		}
		if (req.url === "/cached") {
			res.writeHead(200, { "content-type": "text/html" });
			res.end('<!doctype html><script src="/cached.js"></script>');
			return;
		}
		if (req.url === "/file") {
			res.writeHead(200, { "content-disposition": "attachment; filename=demo.txt" });
			res.end("from Chromium");
			return;
		}
		res.writeHead(200, { "content-type": "text/html" });
		res.end(`<!doctype html><title>Browser test</title>
			<style>body{height:2500px}#button{display:block;color:rgb(10,20,30);width:100px;height:40px}</style>
			<button id="button" onclick="this.textContent='Done'">Start</button>
			<input id="text"><input type="file" id="file"><a href="/file" download>Download</a>
			<script>console.log('loaded')</script>`);
	});
	await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
	t.after(async () => {
		for (const engine of engines) await engine.close();
		server.close();
		await rm(root, { recursive: true, force: true });
	});
	const address = server.address();
	assert(address && typeof address !== "string");
	const url = `http://127.0.0.1:${address.port}/`;
	const scope = { folder, conversation: "main", project: "project", agent: true };
	const run = (command: Command, override?: Partial<Scope>) => engine.run({ ...scope, ...override }, command);
	const human = (command: Command) => run(command, { agent: false });
	const state = async (since?: number) => (await human({ action: "state", since })).state!;
	const evaluate = async (script: string) => (await run({ action: "evaluate", script })).result;
	return { url, run, human, evaluate, state, engine, folder, root, requests, server, start };
}
