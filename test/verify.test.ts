import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { type TestContext, test } from "node:test";
import type { BrowserContext } from "playwright";
import type { Command, Verification } from "../protocol.ts";
import { delta, difference, newEntries } from "../visual-diff.ts";
import { fixture } from "./fixture.ts";

const phone = { name: "Phone", width: 400, height: 300 };
const wide = { name: "Wide", width: 700, height: 300 };

/** A page whose box changes when `changed` is set, beside a square with another colour at every load. */
async function site(t: TestContext) {
	const page = { changed: false, loads: 0, moving: false };
	const server = createServer((request, response) => {
		if (request.url?.startsWith("/late")) {
			setTimeout(() => response.end("ok"), 700);
			return;
		}
		if (request.url === "/stream") {
			response.writeHead(200, { "content-type": "text/event-stream" });
			response.write("data: open\n\n");
			return;
		}
		if (request.url !== "/") {
			response.writeHead(404);
			response.end();
			return;
		}
		page.loads++;
		response.setHeader("content-type", "text/html");
		response.end(`<!doctype html><title>Shop</title><link rel="icon" href="data:,">
			<style>body{margin:0;height:2000px;min-width:500px}div{position:absolute;top:220px;height:50px}
			#box{left:20px;width:100px;background:${page.changed ? "#c00" : "#00c"}}
			#clock{left:200px;width:40px;background:rgb(0,${page.loads * 40},0)}
			#late{left:300px;width:20px}
			#spin{left:340px;width:20px;background:#000;animation:spin 1s infinite linear}@keyframes spin{to{rotate:1turn}}</style>
			<div id="box"></div><div id="clock"></div><div id="late"></div><div id="spin"></div><input id="text">
			<script>new EventSource("/stream");console.error("known problem");
			fetch("/late").then(()=>{late.style.background="#080"});
			${page.moving ? "let n=0;setInterval(()=>{late.style.width=(n++%50)+'px'},20);" : ""}
			${page.changed ? 'console.error("new problem");fetch("/gone?key=hidden");' : ""}</script>`);
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => {
		server.closeAllConnections();
		server.close();
	});
	const address = server.address();
	assert(address && typeof address !== "string");
	return { page, url: `http://127.0.0.1:${address.port}/` };
}

test("verifies a change against an earlier run: pixels, ignored areas, new problems, viewport and scroll", async (t) => {
	const { run, human, state, evaluate } = await fixture(t);
	const { page, url } = await site(t);
	await run({ action: "navigate", url });
	await evaluate("scrollTo(0,200)");
	const { active: tab, viewport } = await state();
	const command = { action: "verify", tab, sizes: [phone, wide] } satisfies Command;
	await assert.rejects(run(command), /owner/);
	await assert.rejects(human({ ...command, sizes: [] }), /Choose 1 to 4/);
	await assert.rejects(human({ ...command, tab: "stale" }), /Select the page/);

	const verify = async (extra = {}) => (await human({ ...command, ...extra })).verification!;
	const before = await verify();
	assert.equal(before.url, url);
	assert.deepEqual(before.scroll, { x: 0, y: 200 });
	assert.deepEqual(
		before.shots.map(({ name, overflow, scroll, stable }) => ({ name, overflow, scroll, stable })),
		[
			{ name: "Phone", overflow: 100, scroll: { x: 0, y: 200 }, stable: true },
			{ name: "Wide", overflow: 0, scroll: { x: 0, y: 200 }, stable: true },
		],
	);
	assert.deepEqual(before.errors, ["known problem"]);
	assert.deepEqual(before.failed, []);

	/** Decodes in Chromium, as the pane does. */
	async function pixels(png: string) {
		const { result } = await human({
			action: "evaluate",
			script: `(async()=>{const i=new Image();i.src="data:image/png;base64,${png}";await i.decode();const c=document.createElement("canvas");
				c.width=i.width;c.height=i.height;const x=c.getContext("2d");x.drawImage(i,0,0);
				return {width:i.width,height:i.height,data:Array.from(x.getImageData(0,0,i.width,i.height).data)}})()`,
		});
		const { width, height, data } = result as { width: number; height: number; data: number[] };
		return { width, height, data: Uint8ClampedArray.from(data) };
	}
	async function compare(a: Verification, b: Verification, i: number, ignore?: Parameters<typeof difference>[2]) {
		const result = delta(await pixels(a.shots[i].png), await pixels(b.shots[i].png));
		return difference({ ...result, values: result.values! }, 1, ignore);
	}

	// The page moved on since. The run goes back to where the first one looked.
	await human({ action: "evaluate", script: "scrollTo(0,900)" });
	page.changed = true;
	const after = await verify({ scroll: before.scroll });
	const box = { x: 20, y: 20, width: 100, height: 50 };
	const clock = { x: 200, y: 20, width: 40, height: 50 };
	for (const [i, size] of [phone, wide].entries()) {
		const all = await compare(before, after, i);
		assert.equal(all.changed, 100 * 50 + 40 * 50, size.name);
		assert.deepEqual(all.regions, [box, clock]);
		const rest = await compare(before, after, i, [clock]);
		assert.equal(rest.changed, 5000);
		assert.equal(rest.compared, size.width * size.height - 2000);
	}
	assert.deepEqual(newEntries(before.errors, after.errors), ["new problem"]);
	assert.deepEqual(newEntries(before.failed, after.failed), [`GET 404 fetch ${url}gone`]);

	const restored = await state();
	assert.deepEqual(restored.viewport, viewport);
	assert.equal(restored.control, "human");
	assert.equal((await human({ action: "evaluate", script: "scrollY" })).result, 900);
});

test("a page that keeps moving is pictured in bounded time and reported as unstable", async (t) => {
	const { run, human, state } = await fixture(t);
	const { page, url } = await site(t);
	page.moving = true;
	await run({ action: "navigate", url });
	const { active: tab, viewport } = await state();
	const start = Date.now();
	const { verification } = await human({ action: "verify", tab, sizes: [phone] });
	assert.equal(verification?.shots[0].stable, false);
	assert.ok(Date.now() - start < 12_000);
	assert.deepEqual((await state()).viewport, viewport);
});

test("one repeated frame during continued motion is not a stable verification", async (t) => {
	const { engine, run, human, state } = await fixture(t);
	const { url } = await site(t);
	await run({ action: "navigate", url });
	const { active: tab } = await state();
	const { projects } = engine as unknown as { projects: Map<string, { context: Promise<BrowserContext> }> };
	const page = (await projects.get("project")!.context).pages().find((p) => p.url() === url)!;
	const capture = page.screenshot.bind(page);
	let frame = 0;
	t.mock.method(page, "screenshot", async (options: Parameters<typeof capture>[0]) => {
		// Each visible state lasts two samples. Adjacent PNGs match once per pair.
		await page.evaluate(
			(n) => {
				document.body.style.background = n % 2 ? "red" : "white";
			},
			Math.floor(frame++ / 2),
		);
		return capture(options);
	});
	const { verification } = await human({ action: "verify", tab, sizes: [phone] });
	assert.equal(verification?.shots[0].stable, false);
});

test("a failed reload reports why and restores the viewport", async (t) => {
	const { run, human, state, server, url } = await fixture(t);
	await run({ action: "navigate", url });
	const { active: tab, viewport } = await state();
	server.closeAllConnections();
	await new Promise((done) => server.close(done));
	await assert.rejects(human({ action: "verify", tab, sizes: [phone] }), /ERR_CONNECTION_REFUSED/);
	assert.deepEqual((await state()).viewport, viewport);
});

test("sees a changed stylesheet that the browser may still cache", async (t) => {
	const { run, human, state } = await fixture(t);
	let color = "#00c";
	const server = createServer((request, response) => {
		const css = request.url === "/style.css";
		response.setHeader("content-type", css ? "text/css" : "text/html");
		if (css) response.setHeader("cache-control", "max-age=3600");
		response.end(
			css ? `body{background:${color}}` : '<!doctype html><link rel="stylesheet" href="/style.css"><p>Text',
		);
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => {
		server.closeAllConnections();
		server.close();
	});
	const address = server.address();
	assert(address && typeof address !== "string");
	await run({ action: "navigate", url: `http://127.0.0.1:${address.port}/` });
	const { active: tab } = await state();
	const verify = async () => (await human({ action: "verify", tab, sizes: [phone] })).verification!.shots[0].png;
	const before = await verify();
	assert.equal(await verify(), before);
	color = "#c00";
	assert.notEqual(await verify(), before);
});
