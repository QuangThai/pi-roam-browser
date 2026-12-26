import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import type { Workflow } from "../protocol.ts";
import { SavedTabs } from "../saved-tabs.ts";
import { fromRecording, playwrightSource, runTests, type TestResult } from "../test-suite.ts";
import { fixture } from "./fixture.ts";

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
