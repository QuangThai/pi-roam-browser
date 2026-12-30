import assert from "node:assert/strict";
import { test } from "node:test";
import { type BrowserContext, chromium } from "playwright";
import { fixture } from "./fixture.ts";

const desktop = process.env.PI_BROWSER_DESKTOP_TEST === "1";
const login = { action: "manualLogin", engine: "chromium" } as const;
const chrome = { action: "switchEngine", engine: "chrome" } as const;

for (const channel of ["chromium", "chrome"] as const)
	test(`manual sign-in holds the ${channel} profile until window close and explicit resume`, async (t) => {
		const login = { action: "manualLogin", engine: channel } as const;
		const launch = chromium.launchPersistentContext.bind(chromium);
		let window: BrowserContext | undefined;
		let original = "";
		t.mock.method(chromium, "launchPersistentContext", async (...[dir, options]: Parameters<typeof launch>) => {
			assert.equal(options?.chromiumSandbox, true);
			if (options?.channel === channel) {
				if (!original) original = String(dir);
				assert.equal(dir, original);
			}
			const context = await launch(dir, desktop ? options : { ...options, headless: true, channel: "chromium" });
			if (options?.headless === false) window = context;
			return context;
		});
		const { url, human, run, state } = await fixture(t);
		if (channel === "chrome") {
			await human(chrome);
			await human({ action: "resume" });
		}
		await run({ action: "navigate", url });
		await assert.rejects(run(login), /owner/);
		await assert.rejects(run(chrome), /owner/);
		const opening = human(login);
		await assert.rejects(human(login), /paused/);
		await opening;
		assert.ok(window);
		const paused = await state();
		assert.equal(paused.control, "human");
		assert.equal(paused.manualLogin, channel);
		assert.equal(paused.frame, undefined);
		assert.deepEqual(paused.tabs, []);
		await assert.rejects(run({ action: "tabs" }, { conversation: "second" }), /paused/);
		await assert.rejects(human({ action: "resume" }), /paused/);
		await assert.rejects(human(chrome), /paused/);
		const page = window.pages()[0];
		await page.goto(`${url}manual-test`);
		await page.evaluate(() => {
			localStorage.setItem("fixture", "manual");
		});
		if (desktop) {
			const closed = window.waitForEvent("close", { timeout: 8000 });
			await page.close();
			await closed;
		} else await window.close();
		await assert.rejects(run({ action: "tabs" }), /human control/);
		assert.equal((await state()).control, "human");
		assert.equal(
			(await human({ action: "evaluate", script: "document.cookie.includes('sample=fixture')" })).result,
			true,
		);
		await human({ action: "resume" });
		assert.equal((await run({ action: "evaluate", script: "localStorage.getItem('fixture')" })).result, "manual");
	});

test("engine selection persists with separate profiles and survives failed launch", async (t) => {
	const launch = chromium.launchPersistentContext.bind(chromium);
	const profiles = new Map<string, string>();
	let missing = true;
	t.mock.method(chromium, "launchPersistentContext", async (...[dir, options]: Parameters<typeof launch>) => {
		assert.equal(options?.chromiumSandbox, true);
		assert.equal(options?.headless, true);
		profiles.set(options.channel!, String(dir));
		if (options.channel === "chrome" && missing) throw Error("missing");
		return launch(dir, desktop ? options : { ...options, channel: "chromium" });
	});
	const { run, url, human, engine, start, folder, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	await evaluate("localStorage.setItem('fixture','original')");
	await assert.rejects(human(chrome), /Cannot start/);
	assert.equal(await evaluate("localStorage.getItem('fixture')"), "original");
	missing = false;
	await human(chrome);
	assert.notEqual(profiles.get("chrome"), profiles.get("chromium"));
	assert.equal(
		(await human({ action: "evaluate", script: "localStorage.getItem('fixture') ?? 'empty'" })).result,
		"empty",
	);
	await engine.close();
	const next = start();
	const scope = { folder, project: "project", conversation: "main", agent: false };
	assert.equal((await next.run(scope, { action: "state" })).state?.settings?.engine, "chrome");
	await next.run(scope, { action: "evaluate", script: "location.href" });
	await next.run(scope, { action: "switchEngine", engine: "chromium" });
	assert.equal(
		(await next.run(scope, { action: "evaluate", script: "localStorage.getItem('fixture')" })).result,
		"original",
	);
});

test("manual login rejects a stale selection and protects open pages when restore is off", async (t) => {
	const { url, run, human } = await fixture(t);
	await run({ action: "navigate", url });
	await assert.rejects(human({ ...login, engine: "chrome" }), /changed/);
	await human({ action: "preferences", settings: { restore: false, remember: true, zoom: 100, engine: "chrome" } });
	await assert.rejects(human(login), /Restore open tabs/);
	assert.equal((await run({ action: "evaluate", script: "location.href" })).result, url);
});

test("a handoff never interrupts a different conversation or loses takeover when a desktop is unavailable", async (t) => {
	const launch = chromium.launchPersistentContext.bind(chromium);
	t.mock.method(chromium, "launchPersistentContext", async (...[dir, options]: Parameters<typeof launch>) => {
		if (options?.headless === false) throw Error("No desktop");
		return launch(dir, options);
	});
	const { url, run, human, state } = await fixture(t);
	await run({ action: "navigate", url });
	await assert.rejects(human(login), /desktop/);
	assert.equal((await state()).control, "human");
	await assert.rejects(run({ action: "tabs" }), /human control/);
	assert.equal((await human({ action: "evaluate", script: "location.href" })).result, url);
	await human({ action: "resume" });
	await run({ action: "navigate", url: `${url}other` }, { conversation: "other" });
	await assert.rejects(human(login), /other conversations/);
	await assert.rejects(human(chrome), /other conversations/);
	assert.equal(
		(await run({ action: "evaluate", script: "location.href" }, { conversation: "other" })).result,
		`${url}other`,
	);
});
