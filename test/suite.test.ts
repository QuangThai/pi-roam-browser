import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { Workflow } from "../protocol.ts";
import { SavedTabs } from "../saved-tabs.ts";
import { fromRecording, playwrightSource, runTests, type TestResult } from "../test-suite.ts";
import { fixture } from "./fixture.ts";

test("runs workflows at multiple sizes, detects mobile overflow and restores the active viewport", async (t) => {
	const { run, human, state, url } = await fixture(t);
	await run({ action: "navigate", url });
	const { active: tab, viewport, fitPane } = await state();
	const sizes = [
		{ name: "Phone", width: 375, height: 720 },
		{ name: "Wide", width: 1000, height: 800 },
	];
	const command = { action: "testViewport", id: "example", tab, device: sizes[0] } as const;
	await assert.rejects(run(command), /owner/);
	await assert.rejects(human(command), /Take over/);
	await human({ action: "takeover" });
	const results: TestResult[] = [];
	const flow: Workflow = { name: "Layout", start: url, steps: [{ kind: "visible", selector: "#button" }] };
	await runTests(
		[flow],
		tab,
		async (c) => {
			const result = await human(c);
			if (c.action === "testStep" && !c.step && !c.checkOverflow)
				await human({ action: "evaluate", script: "document.body.style.minWidth='640px'" });
			return result;
		},
		new AbortController().signal,
		() => {},
		async () => {},
		(r) => results.push(r),
		sizes,
		true,
	);
	assert.deepEqual(
		results.map((r) => [r.device?.width, r.passed]),
		[
			[375, false],
			[1000, true],
		],
	);
	assert.equal(results[0].kind, "layout");
	assert.ok(results[0].overflow! > 0);
	assert.deepEqual((await state()).viewport, viewport);
	assert.equal((await state()).fitPane, fitPane);
	await human(command);
	await assert.rejects(human({ ...command, id: "other" }), /already active/);
	await human({ action: "resume" });
	assert.deepEqual((await state()).viewport, viewport);
});

test("stop during manual input releases the temporary size and skips later devices", async () => {
	const stop = new AbortController();
	const events: string[] = [];
	const sizes = [
		{ name: "Mobile", width: 390, height: 844 },
		{ name: "Tablet", width: 768, height: 1024 },
	];
	await runTests(
		[{ name: "Form", start: "https://example.org/", steps: [{ kind: "manual" }] }],
		"1",
		async (command) => {
			if (command.action === "testViewport") events.push(command.device?.name ?? "restore");
			return {};
		},
		stop.signal,
		() => {},
		async () => stop.abort(),
		() => assert.fail("Aborted run reported a result"),
		sizes,
	);
	assert.deepEqual(events, ["Mobile", "restore"]);
});

test("saved workflows survive restart, re-find a moved control and keep private input out of exports", async (t) => {
	const { run, human, state, url, root } = await fixture(t);
	await run({ action: "navigate", url: `${url}?token=private#secret` });
	const tab = (await state()).active;
	const library = { action: "workflows", tab } as const;
	await assert.rejects(run(library), /owner/);
	await assert.rejects(human(library), /Take over/);
	await human({ action: "takeover" });
	const input = { kind: "click", x: 20, y: 20 } as const;
	const target = (await human({ action: "recorder", tab, input, suggest: true })).recorded!;
	assert.equal(target.selector, "button#button");
	const flow = fromRecording(url, [{ input, target }, {}]);
	flow.name = "Save 'item'";
	flow.steps.push({ kind: "text", selector: "#button", value: "Done" });
	const source = playwrightSource(flow);
	assert.match(source, /page.pause/);
	assert.match(source, /toContainText/);
	assert.doesNotMatch(source, /private|secret|signature/);
	assert.doesNotMatch(JSON.stringify(flow), /private|secret|signature/);
	await human({ ...library, save: flow });
	await assert.rejects(human({ ...library, save: { ...flow, start: "https://other.example/" } }), /starting site/);
	const file = join(root, "tests.json");
	const store = new SavedTabs(file);
	await store.workflows({ ...library, save: flow });
	assert.deepEqual(await new SavedTabs(file).workflows(library), [flow]);
	assert.ok(!("workflows" in (await store.library("a", { action: "library" }))));
	const command = { action: "testStep", tab, start: url } as const;
	await assert.rejects(run(command), /owner/);
	await assert.rejects(human({ ...command, tab: "wrong" }), /Tab/);
	await human(command);
	await human({ action: "evaluate", script: "document.querySelector('#button').style.marginLeft='180px'" });
	await human({ ...command, step: flow.steps[0] });
	assert.equal((await human({ ...command, step: flow.steps[2] })).waiting, undefined);
	await assert.rejects(human({ ...command, step: { kind: "visible", selector: "input" } }), /Ambiguous/);
	assert.equal((await human({ ...command, step: { kind: "hidden", selector: ".missing" } })).waiting, undefined);
	assert.ok((await human({ ...command, step: { kind: "exists", selector: ".missing" } })).waiting);
	assert.equal((await human({ ...command, step: { kind: "url", value: url } })).waiting, undefined);
	assert.deepEqual((await human({ ...library, remove: flow.name })).workflows, []);
	await human({ action: "resume" });
	await assert.rejects(human(command), /Take over/);
});

test("runs tests in order, retries missing elements and reports failed steps without skipping the next test", async () => {
	const flow: Workflow = { name: "Fail", start: "https://test/", steps: [{ kind: "visible", selector: "#test" }] };
	let attempts = 0;
	const results: TestResult[] = [];
	await runTests(
		[flow, { ...flow, name: "Pass" }],
		"tab",
		async (command) => {
			if (command.action === "testStep" && command.step) {
				attempts++;
				if (attempts === 1) throw new Error("Ambiguous selector");
				if (attempts === 2) return { waiting: "Loading" };
			}
			return {};
		},
		new AbortController().signal,
		() => {},
		async () => {},
		(r) => results.push(r),
	);
	assert.equal(attempts, 3);
	assert.deepEqual(
		results.map((r) => [r.name, r.step, r.passed]),
		[
			["Fail", 1, false],
			["Pass", 1, true],
		],
	);
});
