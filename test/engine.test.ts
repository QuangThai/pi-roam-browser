import assert from "node:assert/strict";
import { readdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import type { BrowserContext } from "playwright";
import type { BrowserState, Command } from "../protocol.ts";
import type { Tab } from "../tab.ts";
import { fixture } from "./fixture.ts";

/** What a test reaches for inside the engine, to end its Chromium as a crash would. */
type Inside = { projects: Map<string, { context: Promise<BrowserContext> }> };

async function until(state: () => Promise<BrowserState>, matches: (snapshot: BrowserState) => boolean) {
	// Generous, as a hosted runner can take many times as long as a desk. It returns as soon as the state is there.
	const deadline = Date.now() + 30_000;
	let snapshot: BrowserState;
	do {
		snapshot = await state();
		if (matches(snapshot)) return snapshot;
		await delay(30);
	} while (Date.now() < deadline);
	assert.fail(`Timed out waiting for browser state: ${JSON.stringify({ ...snapshot, frame: !!snapshot.frame })}`);
}

test("chat and terminal links reuse the blank tab or focus an exact URL without reloading", async (t) => {
	const { human, state, url } = await fixture(t);
	const blank = await state();
	const link = { action: "openLink", url: `${url}preview?q=test#one` } as const;
	await human(link);
	const first = await state();
	assert.equal(first.active, blank.active);
	assert.deepEqual(
		first.tabs.map((tab) => tab.url),
		[link.url],
	);
	await human({ action: "evaluate", script: "document.title = 'Unsaved'" });
	await human({ ...link, url: `${url}preview?q=test#two` });
	assert.notEqual((await state()).active, first.active);
	await human(link);
	await human(link);
	const focused = await state();
	assert.equal(focused.active, first.active);
	assert.equal(focused.tabs.length, 2);
	assert.equal((await human({ action: "evaluate", script: "document.title" })).result, "Unsaved");
	await human({ action: "new", url: link.url });
	assert.equal((await state()).tabs.length, 3);
});

test("pane measurements resize automatic tabs without taking over or replacing an agent's viewport", async (t) => {
	const { human, run, evaluate } = await fixture(t);
	const pane = { width: 509, height: 714 };
	const first = (await human({ action: "state", pane })).state!;
	assert.equal(first.control, "idle");
	assert.deepEqual(await evaluate("[innerWidth, innerHeight]"), [509, 714]);
	await run({ action: "resize", width: 375, height: 720 });
	const fixed = (await human({ action: "state", pane })).state!;
	assert.equal(fixed.fitPane, false);
	assert.deepEqual(await evaluate("[innerWidth, innerHeight]"), [375, 720]);
	await run({ action: "new" });
	assert.deepEqual((await human({ action: "state", pane })).state!.viewport, pane);
	await run({ action: "switch", tab: first.active });
	assert.equal((await human({ action: "state", pane })).state!.fitPane, false);
});

test("the first JPEG after resizing a static page matches the new input coordinates", async (t) => {
	const { human, run, url, state, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	await until(state, (snapshot) => !!snapshot.frame);
	for (const width of [316, 896, 316, 896]) {
		const pane = { width, height: 652 };
		const resized = (await human({ action: "state", pane })).state!;
		const snapshot = resized.frame ? resized : await until(state, (s) => !!s.frame);
		assert.equal(snapshot.control, "idle");
		assert.deepEqual(snapshot.viewport, pane);
		const jpeg = Buffer.from(snapshot.frame!, "base64");
		const marker = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
		assert.ok(marker >= 0, "Expected a baseline JPEG from Chromium");
		assert.equal(jpeg.readUInt16BE(marker + 7), width);
		assert.equal(jpeg.readUInt16BE(marker + 5), pane.height);
	}
	await run({ action: "mouse", event: "click", x: 20, y: 20 });
	assert.equal(await evaluate("document.querySelector('#button').textContent"), "Done");
});

test("split view streams only the requested conversation's second tab without taking control", async (t) => {
	const { run, human, state, url } = await fixture(t);
	await run({ action: "navigate", url });
	const tab = (await state()).active;
	await run({ action: "new", url: new URL("/icon", url).href });
	const active = (await state()).active;
	const poll = async (since?: number) => (await human({ action: "state", reference: { tab, since } })).state!;
	const both = await until(poll, (s) => !!s.frame && !!s.reference?.frame);
	assert.equal(both.active, active);
	assert.equal(both.control, "idle");
	assert.equal(both.reference?.tab, tab);
	assert.notEqual(both.frame, both.reference?.frame);
	const next = await poll(both.reference?.revision);
	assert.equal(!!next.reference?.frame, next.reference?.revision !== both.reference?.revision);
	assert.equal((await state()).reference, undefined);
	const foreign = await run({ action: "state", reference: { tab } }, { agent: false, conversation: "other" });
	assert.equal(foreign.state?.reference, undefined);
	await run({ action: "close", tab });
	assert.equal((await poll()).reference, undefined);
});

test("Chromium renders revisioned JPEG frames, accepts input and captures matching DOM, style and region data", async (t) => {
	const { url, run, human, state, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	const initial = await until(state, (s) => !!s.frame);
	assert.match(initial.frame!, /^\/9j\//);
	assert.equal(initial.tabs[0].title, "Browser test");
	const after = await state(initial.revision);
	assert.equal(Boolean(after.frame), after.revision !== initial.revision);
	assert.match(String((await run({ action: "read" })).result), /Start/);
	await run({ action: "mouse", event: "click", x: 20, y: 20 });
	assert.equal(await evaluate("document.querySelector('#button').textContent"), "Done");
	await run({ action: "fill", selector: "#text", text: "abc" });
	await run({ action: "key", key: "ArrowLeft" });
	await run({ action: "type", text: "!" });
	assert.equal(await evaluate("document.querySelector('#text').value"), "ab!c");
	await run({ action: "resize", width: 375, height: 720 });
	assert.deepEqual(await evaluate("Promise.resolve([innerWidth,innerHeight])"), [375, 720]);
	// Wait for the resized screencast surface before dispatching wheel input.
	const resized = await until(state, (s) => !!s.frame && s.revision > initial.revision);
	await run({ action: "scroll", dx: 0, dy: 200 });
	await until(state, (s) => s.revision > resized.revision && s.scroll?.y === 200);
	// The compositor can report the offset before the page sees it.
	assert.equal(
		await evaluate(
			"new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(scrollY))))",
		),
		200,
	);
	await evaluate("scrollTo(0,0)");
	await until(state, (s) => s.scroll?.y === 0);
	assert.match((await run({ action: "screenshot" })).screenshot!, /^\/9j\//);
	const { annotation } = await human({ action: "annotate", x: 20, y: 20 });
	assert.match(annotation!.element!, /#button/);
	assert.equal(annotation!.styles!.color, "rgb(10, 20, 30)");
	assert.equal(annotation!.region.width, 100);
	assert.deepEqual(annotation!.viewport, { width: 375, height: 720 });
	assert.match(annotation!.screenshot, /^\/9j\//);
	const region = { x: 11, y: 15, width: 104, height: 67 };
	assert.deepEqual((await human({ action: "annotate", ...region })).annotation!.region, region);
});

test("project authentication persists, tabs are conversation-scoped and other profiles stay isolated", async (t) => {
	const { url, engine, state, run, evaluate } = await fixture(t);
	await run({ action: "new", url });
	const first = await state();
	assert.equal(first.tabs.length, 1);
	await evaluate('document.cookie="test=one; max-age=600"');
	await run({ action: "new", url: `${url}two` });
	assert.equal((await state()).tabs.length, 2);
	await run({ action: "switch", tab: first.active });
	assert.equal(await evaluate("location.href"), url);
	const other = { conversation: "other" };
	await run({ action: "navigate", url }, other);
	await assert.rejects(run({ action: "switch", tab: first.active }, other), /not found/);
	assert.equal((await run({ action: "evaluate", script: "document.cookie" }, other)).result, "test=one");
	await run({ action: "close", tab: first.active });
	assert.equal(await evaluate("location.pathname"), "/two");
	await engine.close();
	await run({ action: "navigate", url });
	assert.equal(await evaluate("document.cookie"), "test=one");
	const different = { project: "other" };
	await run({ action: "navigate", url }, different);
	assert.equal((await run({ action: "evaluate", script: "document.cookie" }, different)).result, "");
	await assert.rejects(run({ action: "navigate", url: "file:///etc/hosts" }), /HTTP/);
});

test("a hard reload fetches what an ordinary one takes from the cache, and fails as one does", async (t) => {
	const { url, run, evaluate, requests, server } = await fixture(t);
	const fetched = () => requests.filter((path) => path === "/cached.js").length;
	await run({ action: "navigate", url: `${url}cached` });
	await run({ action: "reload" });
	assert.equal(fetched(), 1);
	assert.equal((await run({ action: "reload", hard: true })).result, `${url}cached`);
	assert.equal(await evaluate("window.cached"), true);
	assert.equal(fetched(), 2);
	await run({ action: "reload" });
	assert.equal(fetched(), 2);
	server.close();
	server.closeAllConnections();
	await assert.rejects(run({ action: "reload", hard: true }), /ERR_CONNECTION_REFUSED/);
});

test("tab metadata is reused only by viewers with the current conversation snapshot", async (t) => {
	const { run, human, url } = await fixture(t);
	await run({ action: "navigate", url });
	await run({ action: "tabs" });
	const poll = async (knownTabs?: string) => (await human({ action: "state", knownTabs })).state!;
	const first = await poll();
	assert.ok(first.tabsVersion);
	const repeated = await poll(first.tabsVersion);
	assert.equal(repeated.reuseTabs, true);
	assert.deepEqual(repeated.tabs, []);
	const other = await poll();
	assert.deepEqual(other.tabs, first.tabs);
	const elsewhere = await run(
		{ action: "state", knownTabs: first.tabsVersion },
		{ agent: false, conversation: "other" },
	);
	assert.notEqual(elsewhere.state?.tabsVersion, first.tabsVersion);
	assert.equal(elsewhere.state?.tabs.length, 1);
	await human({ action: "pin", tab: first.active, pinned: true });
	const pinned = await poll(first.tabsVersion);
	assert.equal(pinned.tabs[0].pinned, true);
	assert.notEqual(pinned.tabsVersion, first.tabsVersion);
	assert.equal((await poll(other.tabsVersion)).tabs[0].pinned, true);
	await human({ action: "evaluate", script: "document.title='Updated'" });
	await human({ action: "tabs" });
	assert.equal((await poll(pinned.tabsVersion)).tabs[0].title, "Updated");
	await human({ action: "new", url });
	assert.equal((await poll(pinned.tabsVersion)).tabs.length, 2);
});

test("a dropped final scroll paint recovers with a matching JPEG after screencast backpressure", async (t) => {
	const { run, url, state, engine, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	await run({ action: "new", url: `${url}two` });
	const initial = await until(state, (s) => !!s.frame && s.scroll?.y === 0);
	type Streaming = { projects: Map<string, { groups: Map<string, { active: Tab }> }> };
	const tab = (engine as unknown as Streaming).projects.get("project")!.groups.get("main")!.active;
	const session = (await tab.session)!;
	// Hold ACKs while Chromium paints a burst, then let the page go completely
	// idle after the scroll. No extra repaint should be needed for recovery.
	const release = Promise.withResolvers<void>();
	const send = session.send.bind(session);
	let held = 0;
	const gate = t.mock.method(session, "send", async (...args: Parameters<typeof send>) => {
		if (args[0] === "Page.screencastFrameAck") {
			held++;
			await release.promise;
		}
		return send(...args);
	});
	try {
		assert.equal(
			await evaluate(`new Promise(resolve => {
			let n = 0;
			function paint() {
				document.body.style.background = ++n % 2 ? "red" : "blue";
				if (n < 12) requestAnimationFrame(paint);
				else { scrollTo(0,320); resolve(scrollY); }
			}
			requestAnimationFrame(paint);
		})`),
			320,
		);
	} finally {
		gate.mock.restore();
		release.resolve();
	}
	t.diagnostic(`Delayed ${held} frame acknowledgements`);
	const recovered = await until(state, (s) => !!s.frame && s.scroll?.y === 320);
	assert.equal(recovered.active, initial.active);
	assert.ok(recovered.revision > initial.revision);
	assert.notEqual(recovered.frame, initial.frame);
	assert.equal(await evaluate("scrollY"), 320);
});

test("tab groups and scroll survive restart, sleeping tabs and independent workspace copies", async (t) => {
	const { url, run, human, state, engine, start, folder, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	await run({ action: "new", url: `${url}two` });
	const before = await until(state, (s) => !!s.frame);
	const tabs = before.tabs.map((t) => t.id);
	const edit = { action: "editGroup", tabs, name: "Review", color: "green" } as const;
	await assert.rejects(run(edit), /owner/);
	await assert.rejects(human({ ...edit, tabs: [...tabs, "missing"] }), /changed/);
	await human(edit);
	const grouped = await state();
	assert.notEqual(grouped.tabsVersion, before.tabsVersion);
	assert.equal(grouped.control, "idle");
	const id = grouped.tabs[0].group!.id;
	await human({ action: "collapseGroup", id, collapsed: true });
	const requested = await evaluate("scrollTo(0,320); scrollY");
	try {
		await until(state, (s) => s.scroll?.y === 320);
	} catch (error) {
		t.diagnostic(`DOM scrollY after request: ${requested}, at failure: ${await evaluate("scrollY")}`);
		throw error;
	}
	assert.equal(await evaluate("scrollY"), 320);
	const selected = before.tabs.map(({ id, url }) => ({ id, url }));
	const saved = (await human({ action: "saveWorkspace", name: "QA", full: false, selected })).workspaces![0];
	assert.equal(saved.tabs[1].scroll?.y, 320);
	await engine.close();
	const next = start();
	const again = (command: Command) =>
		next.run({ folder, project: "project", conversation: "main", agent: false }, command);
	const restored = (await again({ action: "state" })).state!;
	assert.equal(restored.tabs[0].sleeping, true);
	assert.ok(restored.tabs.every((t) => t.group?.id === id && t.group.collapsed));
	assert.equal((await again({ action: "evaluate", script: "scrollY" })).result, 320);
	await again({ action: "restoreWorkspace", id: saved.id, revision: saved.revision });
	assert.equal((await again({ action: "evaluate", script: "scrollY" })).result, 320);
	const all = (await again({ action: "state" })).state!.tabs;
	assert.equal(all.length, 4);
	assert.equal(all[2].group?.id, all[3].group?.id);
	assert.notEqual(all[2].group?.id, id);
	await again({ action: "ungroup", id });
	const final = (await again({ action: "state" })).state!.tabs;
	assert.equal(final[0].group, undefined);
	assert.equal(final[2].group?.name, "Review");
});

test("a tab switch during title collection returns the current active tab", async (t) => {
	const { engine, run, human, url, state } = await fixture(t);
	await run({ action: "navigate", url });
	const first = (await state()).active;
	await run({ action: "new", url: `${url}two` });
	const context = await (engine as unknown as Inside).projects.get("project")!.context;
	const page = context.pages().find((p) => p.url() === url)!;
	const started = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	const title = page.title.bind(page);
	t.mock.method(
		page,
		"title",
		async () => {
			started.resolve();
			await release.promise;
			return title();
		},
		{ times: 1 },
	);
	const pending = human({ action: "tabs" });
	await started.promise;
	try {
		await human({ action: "switch", tab: first });
	} finally {
		release.resolve();
	}
	assert.equal(((await pending).result as BrowserState).active, first);
});

test("a clean shutdown before the first streamed frame keeps the live scroll offset", async (t) => {
	const { url, run, evaluate, engine, start, folder } = await fixture(t);
	await run({ action: "navigate", url });
	assert.equal(await evaluate("scrollTo(0,320);scrollY"), 320);
	await engine.close();
	const next = start();
	const scope = { folder, conversation: "main", project: "project", agent: false };
	await next.run(scope, { action: "state" });
	assert.equal((await next.run(scope, { action: "evaluate", script: "scrollY" })).result, 320);
});

test("tabs reopen after a restart as they were, each loading once it is used", async (t) => {
	const { url, run, human, evaluate, requests, engine, folder, start } = await fixture(t);
	await run({ action: "navigate", url: `${url}one` });
	await run({ action: "new", url: `${url}two` });
	await run({ action: "resize", width: 390, height: 844 });
	await run({ action: "new", url: `${url}three` });
	const before = (await run({ action: "tabs" })).result as BrowserState;
	await run({ action: "switch", tab: before.tabs[1].id });
	await run({ action: "navigate", url: `${url}other` }, { conversation: "other" });
	await engine.close();
	requests.length = 0;

	const next = start();
	const scope = { folder, conversation: "main", project: "project" };
	const again = (command: Command, agent = true) => next.run({ ...scope, agent }, command);
	const after = (await again({ action: "tabs" })).result as BrowserState;
	assert.deepEqual(
		after.tabs,
		before.tabs.map((tab, index) =>
			index === 1 ? tab : { id: tab.id, url: tab.url, title: tab.title, pinned: tab.pinned, sleeping: true },
		),
	);
	assert.equal(after.active, before.tabs[1].id);
	assert.deepEqual(after.viewport, { width: 390, height: 844 });
	assert.equal(after.fitPane, false);
	assert.deepEqual(requests, []);
	assert.equal((await again({ action: "evaluate", script: "location.pathname" })).result, "/two");
	assert.deepEqual(
		requests.filter((path) => path !== "/favicon.ico"),
		["/two"],
	);
	// A new tab joins them, and one that a person closes stays closed.
	await again({ action: "switch", tab: before.tabs[2].id });
	assert.equal((await again({ action: "evaluate", script: "location.pathname" })).result, "/three");
	assert.equal(requests.filter((path) => path === "/three").length, 1);
	assert.equal(requests.filter((path) => path === "/one").length, 0);
	await again({ action: "new", url: `${url}four` });
	await again({ action: "close", tab: before.tabs[0].id });
	await next.close();
	const last = (await run({ action: "tabs" })).result as BrowserState;
	assert.deepEqual(
		last.tabs.map((tab) => new URL(tab.url).pathname),
		["/two", "/three", "/four"],
	);
	assert.equal(await evaluate("location.pathname"), "/four");
	assert.equal((await human({ action: "state" })).state!.closed, undefined);
});

test("an idle browser says how many tabs it closed with, and listing them reopens them without a takeover", async (t) => {
	const { url, run, human, state } = await fixture(t, 5000);
	await run({ action: "navigate", url });
	const closed = await until(state, (s) => s.tabs.length === 0);
	assert.equal(closed.closed, 1);
	await human({ action: "tabs" });
	const reopened = await until(state, (s) => !!s.frame && s.tabs[0]?.title === "Browser test");
	assert.equal(reopened.tabs[0].url, url);
	assert.equal(reopened.control, "idle");
});

test("tabs survive Chromium dying, and a server that is not running yet", async (t) => {
	const { url, run, state, evaluate, server, engine } = await fixture(t);
	await run({ action: "navigate", url });
	await until(state, (s) => !!s.frame);
	await delay(1000);
	const session = await (engine as unknown as Inside).projects.get("project")!.context;
	const page = session.pages()[0];
	const crash = await session.newCDPSession(page);
	const gone = new Promise((done) => session.once("close", done));
	await crash.send("Browser.close" as "Page.enable").catch(() => {});
	await gone;
	assert.equal((await until(state, (s) => s.tabs.length === 0)).closed, 1);
	const { port } = new URL(url);
	server.closeAllConnections();
	await new Promise((done) => server.close(done));
	await run({ action: "tabs" });
	const failed = await until(state, (s) => !!s.tabs[0]?.failed);
	assert.equal(failed.tabs[0].failed, url);
	// Still there after another restart, now that the server is back.
	await engine.close();
	await new Promise<void>((done) => server.listen(Number(port), "127.0.0.1", done));
	assert.equal(await evaluate("document.title"), "Browser test");
});

test("a damaged file of tabs opens an empty browser", async (t) => {
	const { run, root, url, engine, start } = await fixture(t);
	await run({ action: "navigate", url });
	await run({ action: "tabs" });
	await engine.close();
	const [file] = (await readdir(join(root, "profiles"))).filter((name) => name.endsWith(".tabs.json"));
	const path = join(root, "profiles", file);
	assert.match(await readFile(path, "utf8"), /Browser test/);
	await writeFile(path, '[{"conversation":"main","tabs":[{"url":5}]}]');
	const next = start();
	const scope = { folder: root, conversation: "main", project: "project", agent: true };
	const { tabs } = (await next.run(scope, { action: "tabs" })).result as BrowserState;
	assert.deepEqual(
		tabs.map((tab) => tab.url),
		["about:blank"],
	);
});

test("takeover blocks all project agents, interrupts pending actions and discards private diagnostics on resume", async (t) => {
	const { url, run, human, state, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	const pending = assert.rejects(run({ action: "click", selector: "#missing" }), /human control/);
	await until(state, (s) => s.control === "agent");
	await human({ action: "key", key: "Tab" });
	await pending;
	assert.equal((await state()).control, "human");
	await assert.rejects(run({ action: "resume" }), /owner/);
	await assert.rejects(run({ action: "annotate", x: 10, y: 10 }), /owner/);
	const pendingResume = human({ action: "resume" });
	await human({ action: "takeover" });
	await pendingResume;
	assert.equal((await state()).control, "human");
	await assert.rejects(run({ action: "screenshot" }), /human control/);
	await assert.rejects(run({ action: "read" }, { conversation: "other" }), /human control/);
	await human({ action: "evaluate", script: `console.error('private'); fetch('/private').then(r=>r.text())` });
	for (const panel of ["console", "errors", "network"] as const) {
		assert.match(String((await human({ action: "diagnostics", panel })).result), /private/);
	}
	await human({ action: "resume" });
	assert.equal((await state()).control, "idle");
	for (const panel of ["console", "errors", "network"] as const) {
		assert.doesNotMatch(String((await run({ action: "diagnostics", panel })).result), /private/);
	}
	assert.match(String((await run({ action: "diagnostics", panel: "network" })).result), /GET 200 document/);
	assert.match(String((await run({ action: "diagnostics", panel: "console" })).result), /loaded/);
	assert.equal(await evaluate("performance.getEntriesByType('resource').some(r=>r.name.endsWith('private'))"), false);
});

test("uploads and downloads are regular project files only, with no overwrite or symlink escape", async (t) => {
	const { url, root, folder, run, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	await writeFile(join(folder, "in.txt"), "from project");
	await writeFile(join(root, "out.txt"), "outside");
	await symlink(root, join(folder, "link"), "junction");
	const upload = (path: string) => run({ action: "upload", selector: "#file", path });
	const download = (path: string) => run({ action: "download", selector: "a", path });
	await assert.rejects(upload("link/out.txt"), /inside the project/);
	await assert.rejects(download("../bad.txt"), /inside the project/);
	await assert.rejects(download("link/bad.txt"), /inside the project/);
	await upload("in.txt");
	assert.equal(await evaluate("document.querySelector('#file').files[0].text()"), "from project");
	await download("out.txt");
	assert.equal(await readFile(join(folder, "out.txt"), "utf8"), "from Chromium");
	await assert.rejects(download("in.txt"), /EEXIST/);
	assert.equal(await readFile(join(folder, "in.txt"), "utf8"), "from project");
});

test("pane polling does not keep an idle profile alive or release takeover", async (t) => {
	const { url, state, human, run } = await fixture(t, 2000);
	await human({ action: "navigate", url });
	await human({ action: "takeover" });
	assert.equal((await state()).tabs.length, 1);
	const closed = await until(state, (s) => s.tabs.length === 0);
	assert.equal(closed.control, "human");
	await assert.rejects(run({ action: "new" }), /human control/);
	await human({ action: "resume" });
	await run({ action: "new" });
	assert.equal((await state()).tabs.length, 2);
});

test("moving a tab keeps the active page and only accepts this conversation's tabs", async (t) => {
	const { state, run, human, url } = await fixture(t);
	await run({ action: "navigate", url: `${url}icon` });
	const first = (await until(state, (s) => !!s.tabs[0]?.icon?.startsWith("data:image/png;base64,"))).active;
	await run({ action: "new", url: `${url}second` });
	const second = (await state()).active;
	await assert.rejects(run({ action: "moveTab", tab: first, target: second }), /owner/);
	await human({ action: "moveTab", tab: first, target: second });
	const moved = await state();
	assert.equal(moved.active, second);
	assert.deepEqual(
		moved.tabs.map((t) => t.id),
		[second, first],
	);
	await assert.rejects(human({ action: "moveTab", tab: first, target: "missing" }), /not found/);
});

test("agent cues are transient, tab scoped and never echo input or selectors", async (t) => {
	const { run, state, human, url } = await fixture(t);
	await run({ action: "navigate", url });
	await until(state, (s) => !!s.frame);
	await run({ action: "mouse", event: "move", x: 20, y: 20 });
	const move = await until(state, (s) => !!s.activity?.region);
	assert.deepEqual(move.activity?.point, { x: 20, y: 20 });
	assert.equal(move.activity?.kind, "move");
	await run({ action: "click", selector: "#button" });
	const click = (await until(state, (s) => !!s.activity?.point)).activity!;
	assert.equal(click.kind, "click");
	assert.equal(click.done, true);
	assert.deepEqual(click.point, { x: 58, y: 28 });
	assert.equal(click.region?.width, 100);
	await run({ action: "fill", selector: "#text", text: "private-example" });
	const fill = (await until(state, (s) => !!s.activity?.region)).activity!;
	assert.equal(fill.kind, "type");
	assert.doesNotMatch(JSON.stringify(fill), /private-example|#text/);
	assert.equal(((await run({ action: "tabs" })).result as BrowserState).activity, undefined);
	await run({ action: "key", key: "Q" });
	assert.doesNotMatch(JSON.stringify((await state()).activity), /Q/);
	await run({ action: "scroll", dx: 0, dy: 50 });
	assert.equal((await state()).activity?.kind, "scroll");
	await run({ action: "new" });
	assert.equal((await state()).activity?.point, undefined);
	await run({ action: "switch", tab: move.active });
	assert.equal((await state()).activity, undefined);
	await run({ action: "mouse", event: "click", x: 40, y: 150 });
	await human({ action: "takeover" });
	assert.equal((await state()).activity, undefined);
	await human({ action: "resume" });
	assert.equal((await state()).activity, undefined);
	await run({ action: "navigate", url });
	await until(state, (s) => !s.activity);
});

test("only the owner can capture a PNG of the current viewport or full document", async (t) => {
	const { state, run, human, url } = await fixture(t);
	await run({ action: "navigate", url });
	await run({ action: "resize", width: 375, height: 720 });
	const tab = (await state()).active;
	const capture = { action: "capture", tab, full: false } as const;
	await assert.rejects(run(capture), /owner/);
	await assert.rejects(human({ ...capture, tab: "stale" }), /changed/);
	const viewport = Buffer.from((await human(capture)).png!, "base64");
	assert.equal(viewport.toString("ascii", 1, 4), "PNG");
	assert.equal(viewport.readUInt32BE(16), 375);
	assert.equal(viewport.readUInt32BE(20), 720);
	const full = Buffer.from((await human({ ...capture, full: true })).png!, "base64");
	assert.ok(full.readUInt32BE(20) >= 2500);
	assert.deepEqual((await state()).viewport, { width: 375, height: 720 });
	await human({ action: "evaluate", script: "document.body.style.height='50000px'" });
	await assert.rejects(human({ ...capture, full: true }), /too large/);
});

test("advanced inspection keeps the DOM path and layout local to the owner", async (t) => {
	const { run, human, url, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	await evaluate(
		`document.body.innerHTML='<main id="wrap"><input id="field" aria-required="true" value="secret" data-id="private" style="position:fixed;inset:0;padding:4px 8px;--token:private"></main>'`,
	);
	const command = { action: "inspect", x: 10, y: 10 } as const;
	const info = (await human(command)).inspection?.advanced;
	assert.deepEqual(info?.path, ["html", "body", "main#wrap", "input#field"]);
	assert.equal(info?.computed["padding-left"], "8px");
	assert.equal(info?.attributes["aria-required"], "true");
	assert.doesNotMatch(JSON.stringify(info), /private|secret/);
	await human({ action: "resume" });
	const agent = await run(command);
	assert.equal(agent.inspection, undefined);
	assert.doesNotMatch(String(agent.result), /wrap|aria-required|padding-left|secret/);
});

test("HTML export is owner-only, scoped to the selected element and strips form values", async (t) => {
	const { state, run, human, url, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	await evaluate(
		`document.querySelector("#button").innerHTML='Save<input value="secret"><textarea>private</textarea><span data-token="hidden">label</span>'`,
	);
	const tab = (await state()).active;
	const point = { x: 10, y: 10 };
	const command = { action: "elementHTML", tab, selector: "#button", ...point } as const;
	await assert.rejects(run(command), /owner/);
	const reply = await human({ action: "inspect", ...point });
	assert.equal(reply.inspection?.selector, "#button");
	assert.doesNotMatch(String(reply.result), /secret|private|hidden/);
	assert.match(String(reply.result), /Savelabel/);
	assert.equal(reply.inspection?.styles.color, "rgb(10, 20, 30)");
	assert.equal(reply.inspection?.region.width, 100);
	const html = String((await human(command)).result);
	assert.match(html, /^<button id="button">Save/);
	assert.doesNotMatch(html, /secret|private|hidden|onclick|data-token/);
	await assert.rejects(human({ ...command, selector: "#wrong" }), /changed/);
	await assert.rejects(human({ ...command, tab: "stale" }), /changed/);
});

test("a delayed diagnostics poll cannot read the next tab", async (t) => {
	const { state, run, human, url } = await fixture(t);
	await run({ action: "navigate", url });
	const tab = (await state()).active;
	await run({ action: "new", url: `${url}two` });
	for (const panel of ["console", "network", "errors"] as const) {
		await assert.rejects(human({ action: "diagnostics", panel, tab }), /selected tab changed/);
	}
	const current = (await state()).active;
	const { result } = await human({ action: "diagnostics", panel: "console", tab: current });
	assert.match(String(result), /loaded/);
});

test("clearing one diagnostics panel keeps the others and does not pause Pi", async (t) => {
	const { state, run, human, url } = await fixture(t);
	await run({ action: "navigate", url });
	const tab = (await state()).active;
	const clear = { action: "clearLogs", panel: "console", tab } as const;
	await assert.rejects(run(clear), /owner/);
	await human(clear);
	assert.deepEqual((await run({ action: "diagnostics", panel: "console" })).result, []);
	assert.match(String((await run({ action: "diagnostics", panel: "network" })).result), /GET 200/);
});

test("project library, per-conversation history, pins and preferences survive restart", async (t) => {
	const { state, run, human, url, engine, start, folder } = await fixture(t);
	await assert.rejects(run({ action: "library" }), /owner/);
	await run({ action: "navigate", url: `${url}one?token=secret#private` });
	const first = (await state()).active;
	await run({ action: "new", url: `${url}two` });
	const second = (await state()).active;
	await human({ action: "pin", tab: second, pinned: true });
	assert.deepEqual(
		(await state()).tabs.map((t) => t.id),
		[second, first],
	);
	await human({ action: "moveTab", tab: first, target: second });
	assert.equal((await state()).tabs[0].id, second);
	const mark = { action: "bookmark", url: `${url}two`, title: "Second", remove: false } as const;
	const library = (await human(mark)).library!;
	assert.deepEqual(
		library.history.map((h) => h.url),
		[`${url}two`, `${url}one`],
	);
	const other = (await run({ action: "library" }, { agent: false, conversation: "other" })).library!;
	assert.deepEqual(other.history, []);
	assert.deepEqual(other.bookmarks, library.bookmarks);
	assert.deepEqual((await run({ action: "library" }, { agent: false, project: "elsewhere" })).library!.bookmarks, []);
	const device = { name: "Test", width: 415, height: 875 };
	await human({ action: "device", device, remove: false });
	const settings = { zoom: 125, restore: true, remember: true, viewport: { width: 415, height: 875 } };
	await human({ action: "preferences", settings });
	await engine.close();
	const next = start();
	const again = (command: Command) =>
		next.run({ project: "project", folder, conversation: "main", agent: false }, command);
	const restored = (await again({ action: "library" })).library!;
	assert.deepEqual(restored.devices, [device]);
	assert.deepEqual(restored.settings, settings);
	assert.deepEqual(restored.bookmarks, library.bookmarks);
	assert.deepEqual(restored.history, library.history);
	const tabs = (await again({ action: "tabs" })).result as BrowserState;
	assert.equal(tabs.tabs[0].id, second);
	assert.equal(tabs.tabs[0].pinned, true);
	await again({ action: "new", url: `${url}three` });
	const active = (await again({ action: "state" })).state!;
	assert.deepEqual(active.viewport, settings.viewport);
	assert.equal(active.fitPane, false);
	await again({ action: "forget", url: `${url}one` });
	assert.equal((await again({ action: "library" })).library!.history.length, 2);
	await again({ action: "forget" });
	await again({ ...mark, remove: true });
	await again({ action: "device", device, remove: true });
	await again({ action: "preferences", settings: { ...settings, restore: false, remember: false } });
	await again({ action: "navigate", url: `${url}four` });
	await next.close();
	const last = (await human({ action: "library" })).library!;
	assert.deepEqual(last.history, []);
	assert.deepEqual(last.bookmarks, []);
	assert.deepEqual(last.devices, []);
	assert.equal((await state()).tabs[0].url, "about:blank");
});

test("CSS previews stay on the selected DOM node, restore inline priorities and reject agent edits", async (t) => {
	const { run, state, human, url, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	const tab = (await state()).active;
	const original = "color: purple !important; padding: 1px 2px; border: 0";
	await evaluate(`document.getElementById("button").setAttribute("style",${JSON.stringify(original)})`);
	const inspect = { action: "inspect", x: 20, y: 20 } as const;
	const select = async () => (await human(inspect)).inspection!.selection!;
	const selection = await select();
	const command = {
		action: "previewCSS",
		tab,
		selection,
		patch: { color: "red", padding: "6px 8px", "border-radius": "12px" },
	} as const;
	const check = async (script: string) => (await human({ action: "evaluate", script })).result;
	await assert.rejects(run(command), /owner/);
	await assert.rejects(human({ ...command, tab: "wrong" }), /again/);
	await human(command);
	assert.equal(await check('getComputedStyle(document.querySelector("#button")).color'), "rgb(255, 0, 0)");
	await assert.rejects(human({ ...command, patch: { color: "green", padding: "nonsense" } }), /Invalid padding/);
	assert.equal(await check('getComputedStyle(document.querySelector("#button")).color'), "rgb(255, 0, 0)");
	await human({ ...command, patch: { "font-size": "16px" } });
	assert.equal(await check('getComputedStyle(document.querySelector("#button")).color'), "rgb(128, 0, 128)");
	await human({ action: "resetCSS", tab, selection });
	const inline = 'document.querySelector("#button").getAttribute("style")';
	assert.equal(await check(inline), original);
	await human(command);
	await human({ action: "resume" });
	assert.equal(await evaluate(inline), original);
	const second = await select();
	await assert.rejects(human(command), /again/);
	await check('document.querySelector("#button").outerHTML=document.querySelector("#button").outerHTML');
	await assert.rejects(human({ ...command, selection: second }), /changed/);
	assert.equal(await check(inline), original);
});

test("debug measures one document, rechecks fixes and excludes private takeover logs", async (t) => {
	const { run, human, state, url, evaluate } = await fixture(t);
	await run({ action: "navigate", url: `${url}?token=secret` });
	const tab = (await state()).active;
	await evaluate(`(async()=>{
		document.body.style.minWidth="2000px";
		console.error("hidden diagnostic");
		const img=document.createElement("img");
		document.body.append(img);
		await new Promise(resolve=>{img.onerror=()=>resolve();img.src="/missing-asset?private=secret"});
	})()`);
	const command = { action: "debug", tab } as const;
	const scan = (await human(command)).result as import("../protocol.ts").DebugReport;
	assert.ok(scan.errors >= 1);
	assert.equal(scan.clientErrors, 1);
	assert.equal(scan.brokenImages, 1);
	assert.ok(scan.overflowPx > 0);
	assert.doesNotMatch(JSON.stringify(scan), /hidden|private|secret|http:/);
	assert.equal((await state()).debugRevision, 0);
	await assert.rejects(run({ ...command, tab: "other" }), /tab changed/);
	const check = { ...command, pageId: scan.pageId };
	await run({ action: "reload" });
	const after = (await run(check)).result as typeof scan;
	assert.equal(after.clientErrors + after.errors + after.brokenImages + after.overflowPx, 0);
	assert.equal((await state()).debugRevision, 1);
	await human({ action: "evaluate", script: 'console.error("private")' });
	await assert.rejects(run(check), /human control/);
	await assert.rejects(human(check), /Resume/);
	await human({ action: "resume" });
	const resumed = (await run(check)).result as typeof scan;
	assert.equal(resumed.errors, 0);
	assert.equal(resumed.incomplete, true);
	await run({ action: "navigate", url });
	await assert.rejects(run(check), /page changed/);
});

test("recorder validates the active tab, page, input and click target before replay", async (t) => {
	const { run, state, human, url } = await fixture(t);
	await run({ action: "navigate", url: `${url}?private=secret` });
	const tab = (await state()).active;
	const click = { action: "recorder", tab, input: { kind: "click", x: 20, y: 20 } } as const;
	await assert.rejects(run(click), /owner/);
	await assert.rejects(human(click), /Take over/);
	await human({ action: "takeover" });
	const reply = await human(click);
	assert.equal(reply.recorded?.tag, "button");
	assert.doesNotMatch(JSON.stringify(reply), /secret|Start|private|http/);
	const replay = { ...click, replay: reply.recorded!.signature };
	await assert.rejects(run(replay), /owner/);
	await assert.rejects(human({ ...replay, tab: "stale" }), /Tab/);
	await assert.rejects(human({ ...replay, input: { ...click.input, x: 21 } }), /changed/);
	const read = async () =>
		(await human({ action: "evaluate", script: "document.querySelector('#button').textContent" })).result;
	assert.equal(await read(), "Start");
	await human(replay);
	assert.equal(await read(), "Done");
	await assert.rejects(human(replay), /changed/);
	const key = { ...click, input: { kind: "key", key: "Tab" } } as const;
	await human({ ...key, replay: (await human(key)).recorded!.signature });
	const wheel = { ...click, input: { kind: "scroll", x: 15, y: 120, dx: 0, dy: 60 } } as const;
	const token = (await human(wheel)).recorded!.signature;
	await human({ ...wheel, replay: token });
	await until(state, (s) => s.scroll?.y === 60);
	await human({ action: "evaluate", script: "history.pushState({}, '', '/other')" });
	await assert.rejects(human({ ...wheel, replay: token }), /changed/);
	await human({ action: "resume" });
	await assert.rejects(human(replay), /Take over/);
	await human({ action: "takeover" });
	await human({ action: "navigate", url: `${url}?private=secret` });
	await assert.rejects(human(replay), /changed/);
});

test("site data is owner-only, scoped to the current page and rejects stale edits", async (t) => {
	const { run, human, state, url } = await fixture(t);
	await run({ action: "navigate", url });
	const tab = (await state()).active;
	const local = { action: "storage", tab, url, area: "local" } as const;
	await assert.rejects(run(local), /owner/);
	await assert.rejects(human(local), /Take over/);
	await human({ action: "takeover" });
	await assert.rejects(human({ ...local, url: `${url}other` }), /current page/);
	await assert.rejects(human({ ...local, tab: "wrong" }), /current page/);
	const add = { kind: "add", key: "theme", value: "blue" } as const;
	const list = (await human({ ...local, change: add })).storage!;
	assert.equal(list.total, 1);
	assert.doesNotMatch(JSON.stringify(list), /blue/);
	await assert.rejects(human({ ...local, change: add }), /already exists/);
	const id = list.items[0].id;
	const read = { kind: "read", id } as const;
	assert.equal((await human({ ...local, change: read })).storage?.value, "blue");
	const session = { ...local, area: "session" } as const;
	assert.equal((await human(session)).storage?.total, 0);
	await human({ ...session, change: add });
	await human({ ...local, change: { kind: "update", id, value: "green" } });
	await assert.rejects(human({ ...local, change: { kind: "delete", id } }), /changed/);
	await human({
		action: "evaluate",
		script: 'localStorage.setItem("accessToken","hidden-token");fetch("/api?test").then(r=>r.ok)',
	});
	const hidden = (await human({ ...local, query: "TOKEN" })).storage!;
	assert.equal(hidden.total, 1);
	assert.equal(hidden.items[0].locked, true);
	await assert.rejects(human({ ...local, change: { kind: "read", id: hidden.items[0].id } }), /protected/);
	const cookies = { ...local, area: "cookies" } as const;
	const jar = (await human(cookies)).storage!;
	assert.equal(jar.items[0].key, "private");
	assert.doesNotMatch(JSON.stringify(jar), /hidden-cookie/);
	await assert.rejects(human({ ...cookies, change: { kind: "read", id: jar.items[0].id } }), /private/);
	assert.equal((await human({ ...cookies, change: { kind: "delete", id: jar.items[0].id } })).storage?.total, 0);
	const current = (await human({ ...local, query: "theme" })).storage!;
	await human({ ...local, change: { kind: "delete", id: current.items[0].id } });
	assert.equal((await human({ action: "evaluate", script: "sessionStorage.theme" })).result, "blue");
	await human({ action: "resume" });
	await assert.rejects(human(local), /Take over/);
});

test("cookie deletion respects path and storage pagination filters before slicing", async (t) => {
	const { run, human, state, url } = await fixture(t);
	const target = `${url}shop/cart`;
	await run({ action: "navigate", url: target });
	await human({
		action: "evaluate",
		script: `
		document.cookie="pref=root; Path=/";
		document.cookie="pref=shop; Path=/shop";
		document.cookie="other=hidden; Path=/account";
		for(let i=0;i<56;i++) localStorage.setItem("test-"+i,"a");
	`,
	});
	const cookies = { action: "storage", area: "cookies", tab: (await state()).active, url: target } as const;
	const before = (await human(cookies)).storage!;
	assert.equal(before.total, 2);
	const id = before.items.find((item) => item.cookie?.path === "/shop")!.id;
	const after = (await human({ ...cookies, change: { kind: "delete", id } })).storage!;
	assert.deepEqual(
		after.items.map((item) => item.cookie?.path),
		["/"],
	);
	const local = { ...cookies, area: "local" } as const;
	assert.equal((await human(local)).storage?.items.length, 50);
	assert.equal((await human({ ...local, offset: 50 })).storage?.items.length, 6);
	assert.equal((await human({ ...local, query: "test-55" })).storage?.total, 1);
});

test("performance snapshots and recordings are numeric, scoped to the active tab and owner-only", async (t) => {
	const { state, human, run, url, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	const { active: tab, control } = await state();
	const snapshot = { action: "profile", tab, record: false } as const;
	await assert.rejects(run(snapshot), /owner/);
	await assert.rejects(human({ ...snapshot, tab: "stale" }), /loaded page/);
	await evaluate("fetch('/api?private=hidden').then(r=>r.text())");
	await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(1))))");
	const profile = (await human(snapshot)).profile!;
	assert.ok(profile.elements > 3);
	assert.ok(profile.resources >= 1);
	assert.ok(profile.ttfbMs !== undefined);
	assert.equal(profile.recording, undefined);
	assert.doesNotMatch(JSON.stringify(profile), /hidden|private|http/);
	await evaluate("setTimeout(()=>{const end=performance.now()+150;while(performance.now()<end){}},500)");
	const recording = human({ ...snapshot, record: true });
	await delay(100);
	await assert.rejects(human(snapshot), /already running/);
	const result = (await recording).profile!;
	assert.ok(result.fcpMs !== undefined);
	assert.ok(result.lcpMs !== undefined);
	assert.ok(result.cls !== undefined);
	assert.equal(result.recording?.framesPerSecond.length, 5);
	assert.ok(result.recording!.framesPerSecond.some((n) => n > 0));
	assert.ok(result.recording!.longTasks! >= 1);
	assert.ok(result.recording!.blockingMs! >= 90);
	assert.equal((await state()).control, control);
});

test("request details mask secrets, require the owner and expire on resume", async (t) => {
	const { state, human, run, url } = await fixture(t);
	await run({ action: "navigate", url });
	const tab = (await state()).active;
	await human({
		action: "evaluate",
		script: `fetch("/api?token=hidden-query",{method:"POST",headers:{"content-type":"application/json","Authorization":"Bearer hidden-auth"},body:JSON.stringify({name:"sample",token:"hidden-token"})}).then(r=>r.ok)`,
	});
	const logs = await human({ action: "diagnostics", panel: "network" });
	const entries = logs.result as string[];
	const index = entries.findIndex((line) => line.includes("/api"));
	assert.ok(index >= 0);
	assert.doesNotMatch(entries[index], /hidden/);
	const row = logs.requests![index];
	assert.equal(row.domain, new URL(url).host);
	assert.equal(row.method, "POST");
	assert.equal(row.status, "200");
	assert.equal(row.type, "fetch");
	assert.ok(row.timing && row.timing.start > 0);
	const command = { action: "networkDetail", tab, id: logs.requestIds![index] } as const;
	await assert.rejects(run(command), /owner/);
	const detail = (await human(command)).detail!;
	assert.match(detail.payload, /sample/);
	assert.match(detail.body, /received/);
	assert.ok(detail.timing?.total !== undefined);
	assert.equal(detail.url, new URL("/api", url).href);
	assert.doesNotMatch(JSON.stringify(detail), /hidden|set-cookie|authorization/i);
	await human({ action: "resume" });
	await assert.rejects(human(command), /no longer/);
	const resumed = await run({ action: "diagnostics", panel: "network" });
	assert.equal(resumed.requests, undefined);
	assert.equal(resumed.requestIds, undefined);
});

test("responsive snapshots report overflow and restore viewport and scroll", async (t) => {
	const { state, human, run, url, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	await evaluate("document.body.style.minWidth='600px';scrollTo(0,120)");
	const original = await until(state, (s) => s.scroll?.y === 120);
	const command = {
		action: "responsive" as const,
		tab: original.active,
		sizes: [
			{ name: "Phone", width: 390, height: 844 },
			{ name: "Desktop", width: 1200, height: 760 },
		],
	};
	await assert.rejects(run(command), /owner/);
	const shots = (await human(command)).shots!;
	assert.equal(shots.length, 2);
	assert.ok(shots[0].overflow > 0);
	assert.equal(shots[1].overflow, 0);
	assert.match(shots[0].jpeg, /^\/9j\//);
	const after = await until(state, (s) => s.scroll?.y === 120 && !!s.frame);
	assert.deepEqual(after.viewport, original.viewport);
	assert.equal(after.fitPane, original.fitPane);
	await assert.rejects(human({ ...command, sizes: [] }), /Choose/);
});
