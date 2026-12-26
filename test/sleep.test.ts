import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture } from "./fixture.ts";

test("release inactive renderers and restore the same tab, viewport and scroll on selection", async (t) => {
	const { run, state, url, engine, evaluate, requests } = await fixture(t);
	await run({ action: "navigate", url: `${url}first` });
	await run({ action: "resize", width: 390, height: 844 });
	await evaluate("scrollTo(0,320)");
	const first = (await state()).active;
	await run({ action: "new", url: `${url}second` });
	await engine.sleepIdleTabs();
	assert.ok(!(await state()).tabs[0].sleeping);
	await engine.sleepIdleTabs(Date.now() + 301_000);
	const snapshot = await state();
	assert.equal(snapshot.tabs[0].sleeping, true);
	assert.ok(!snapshot.tabs[1].sleeping);
	await run({ action: "switch", tab: first });
	assert.deepEqual(await evaluate("[location.pathname,innerWidth,innerHeight,scrollY]"), ["/first", 390, 844, 320]);
	assert.equal((await state()).active, first);
	assert.equal(requests.filter((path) => path === "/first").length, 2);
	await engine.sleepIdleTabs(Date.now() + 301_000);
	await run({ action: "close", tab: first });
	assert.equal(await evaluate("location.pathname"), "/second");
});

test("leave pins, edited forms, iframe drafts and tabs with agent work alone", async (t) => {
	const { run, human, state, url, engine, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	const first = (await state()).active;
	await human({ action: "pin", tab: first, pinned: true });
	await human({ action: "resume" });
	await run({ action: "new", url: `${url}form` });
	await run({ action: "fill", selector: "#text", text: "draft" });
	await evaluate("document.querySelector('#text').defaultValue='draft'");
	await run({ action: "new", url: `${url}frame` });
	await evaluate(
		"new Promise(resolve=>{const f=document.createElement('iframe');f.onload=()=>{f.contentDocument.querySelector('textarea').value='draft';resolve(true)};f.srcdoc='<textarea></textarea>';document.body.append(f)})",
	);
	await run({ action: "new", url: `${url}idle` });
	await run({ action: "new", url: `${url}active` });
	const pending = evaluate("new Promise(resolve=>setTimeout(()=>resolve(true),500))");
	await engine.sleepIdleTabs(Date.now() + 301_000);
	assert.ok(!(await state()).tabs.some((tab) => tab.sleeping));
	await pending;
	await engine.sleepIdleTabs(Date.now() + 301_000);
	const { tabs } = await state();
	assert.deepEqual(
		tabs.filter((tab) => tab.sleeping).map((tab) => tab.url),
		[`${url}idle`],
	);
	await run({ action: "close", tab: tabs[3].id });
	assert.equal((await state()).tabs.length, 4);
	await run({ action: "switch", tab: tabs[1].id });
	assert.equal(await evaluate("document.querySelector('#text').value"), "draft");
});
