import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture } from "./fixture.ts";

test("audits the selected document without taking control or overwriting page scripts", async (t) => {
	const { url, run, human, state, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	await evaluate(
		`window.axe="original";document.body.innerHTML='<main><button></button><input value="secret-field"><img src="/icon"></main>';true`,
	);
	const cmd = { action: "audit", tab: (await state()).active, url } as const;
	await assert.rejects(run(cmd), /owner/);
	await assert.rejects(human({ ...cmd, url: `${url}changed` }), /loaded web page/);
	const { audit } = await human(cmd);
	assert.ok(audit);
	const ids = audit.violations.map((v) => v.id);
	assert.ok(ids.includes("button-name") && ids.includes("label") && ids.includes("image-alt"), String(ids));
	assert.doesNotMatch(JSON.stringify(audit), /secret-field|<input/);
	assert.equal((await state()).control, "idle");
	assert.equal(await evaluate("window.axe"), "original");
	await evaluate(
		`document.documentElement.lang="en";document.body.innerHTML="<main><h1>Welcome</h1><button>Save</button></main>";true`,
	);
	const next = (await human(cmd)).audit!;
	assert.ok(next.passed > 0);
	assert.equal(next.violations.length, 0);
	await run({ action: "new", url });
	await assert.rejects(human(cmd), /loaded web page/);
});
