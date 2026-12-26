import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import type { TabCheck } from "../protocol.ts";
import { fixture } from "./fixture.ts";

test("batch checks stay read-only, scoped and bound to the original pages", async (t) => {
	const { url, run, state, human, engine, start, folder, requests } = await fixture(t);
	await run({ action: "navigate", url: `${url}?secret=private-value` });
	const first = (await state()).active;
	await run({ action: "new", url: `${url}other` });
	const second = (await state()).active;
	const targets = [{ tab: first }, { tab: second }];
	const cmd = { action: "checks", targets } as const;
	await human({ action: "agentControl", readOnly: true });
	const rows = (await run(cmd)).result as TabCheck[];
	assert.deepEqual(
		rows.map((r) => r.tab),
		[first, second],
	);
	assert.ok(rows.every((r) => "report" in r));
	assert.doesNotMatch(JSON.stringify(rows), /private-value|127\.0\.0\.1|Browser test/);
	assert.equal((await state()).active, second);
	assert.equal((await state()).control, "idle");
	await assert.rejects(run({ ...cmd, targets: [] }), /distinct/);
	await assert.rejects(run({ ...cmd, targets: [targets[0], targets[0]] }), /distinct/);
	await assert.rejects(
		run({ ...cmd, targets: Array.from({ length: 9 }, (_, i) => ({ tab: String(i) })) }),
		/distinct/,
	);
	assert.deepEqual(
		(await run(cmd, { conversation: "different" })).result,
		targets.map((t) => ({ ...t, reason: "Tab unavailable" })),
	);
	await human({ action: "agentControl", readOnly: false });
	await run({ action: "navigate", url: `${url}changed` });
	const recheck = rows.map((row) => ({ tab: row.tab, pageId: "report" in row ? row.report.pageId : undefined }));
	const again = (await run({ ...cmd, targets: recheck })).result as TabCheck[];
	assert.ok("report" in again[0] && "reason" in again[1]);
	await human({ action: "takeover" });
	await assert.rejects(run(cmd), /human control/);
	await assert.rejects(human(cmd), /human control/);
	await engine.close();
	const next = start();
	const scope = { folder, project: "project", conversation: "main", agent: false };
	await next.run(scope, { action: "state" });
	requests.length = 0;
	const restored = (await next.run(scope, cmd)).result as TabCheck[];
	assert.deepEqual(restored[0], { tab: first, reason: "Sleeping" });
	assert.ok(!requests.some((path) => path?.includes("private-value")));
});

test("Pi targets a field and button from a scoped read and waits for a visible result", async (t) => {
	const { url, run, human, evaluate, state } = await fixture(t);
	await run({ action: "navigate", url });
	const read = { action: "read", refs: true } as const;
	const tree = String((await run(read)).result);
	const button = /button "Start".*?\[ref=(pi-ref:[^\]]+)/.exec(tree)?.[1];
	const field = /textbox.*?\[ref=(pi-ref:[^\]]+)/.exec(tree)?.[1];
	assert.ok(button && field, tree);
	await run({ action: "fill", selector: field, text: "sample-value" });
	await run({ action: "click", selector: button });
	assert.equal(await evaluate("document.querySelector('#text').value"), "sample-value");
	await evaluate("setTimeout(()=>document.querySelector('#button').id='ready',100)");
	assert.match(String((await run({ ...read, waitFor: "#ready" })).result), /Done/);
	await assert.rejects(run({ action: "click", selector: button }), /expired/);
	const fresh = String((await run(read)).result).match(/\[ref=(pi-ref:[^\]]+)/)![1];
	await run({ action: "reload" });
	await assert.rejects(run({ action: "click", selector: fresh }), /expired/);
	const id = (await state()).active;
	const active = String((await run(read)).result).match(/\[ref=(pi-ref:[^\]]+)/)![1];
	await run({ action: "new", url });
	await assert.rejects(run({ action: "click", selector: active }), /expired/);
	await run({ action: "switch", tab: id });
	await human({ action: "takeover" });
	await human({ action: "resume" });
	await assert.rejects(run({ action: "click", selector: active }), /expired/);
	assert.doesNotMatch(JSON.stringify(await human({ action: "agentControl" })), /sample-value|#ready|pi-ref|http/);
});

test("project read-only blocks mutations across conversations and interrupts pending actions", async (t) => {
	const { url, human, run, state } = await fixture(t);
	await run({ action: "navigate", url });
	const lock = { action: "agentControl", readOnly: true } as const;
	await assert.rejects(run(lock), /owner/);
	const interrupted = assert.rejects(run({ action: "click", selector: "#never" }), /read-only|abort/i);
	await delay(80);
	await human(lock);
	await interrupted;
	assert.equal((await state()).agentReadOnly, true);
	await assert.rejects(run({ action: "evaluate", script: "1" }), /Read-only/);
	await assert.rejects(run({ action: "navigate", url }, { conversation: "other" }), /Read-only/);
	assert.match(String((await run({ action: "read" })).result), /Start/);
	const log = (await human({ action: "agentControl" })).agentLog!;
	assert.ok(log.some((row) => row.status === "Interrupted"));
	assert.ok(log.some((row) => row.status === "Blocked"));
	assert.ok(!log.some((row) => row.action === "navigate" && row.status === "Blocked"));
	assert.deepEqual((await human({ action: "agentControl", clear: true })).agentLog, []);
	await human({ action: "agentControl", readOnly: false });
	await run({ action: "click", selector: "#button" });
});
