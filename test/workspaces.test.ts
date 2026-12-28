import assert from "node:assert/strict";
import { mkdir, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import type { BrowserState } from "../protocol.ts";
import { SavedTabs } from "../saved-tabs.ts";
import { fixture } from "./fixture.ts";

test("failed restore changes preserve the previous session and can be retried", async (t) => {
	const { root } = await fixture(t);
	const path = join(root, "restore.json");
	const store = new SavedTabs(path);
	await store.load();
	const tabs = [{ id: "one", url: "https://example.org/", title: "Saved", pinned: true }];
	store.set("main", tabs);
	await store.write();
	// Block only the temporary write, independent of OS permission semantics.
	const blocked = `${path}.new`;
	await mkdir(blocked);
	const disable = { action: "preferences", settings: { ...store.settings, restore: false } } as const;
	await assert.rejects(store.library("main", disable), /Could not save/);
	assert.ok(store.settings.restore);
	assert.deepEqual(store.get("main"), tabs);
	const intact = new SavedTabs(path);
	await intact.load();
	assert.deepEqual(intact.get("main"), tabs);
	await rmdir(blocked);
	await store.library("main", disable);
	const reopened = new SavedTabs(path);
	await reopened.load();
	assert.equal(reopened.settings.restore, false);
	assert.deepEqual(reopened.get("main"), []);
});

test("explicit workspaces outlive automatic restore and only keep optional URL components by choice", async (t) => {
	const { root } = await fixture(t);
	const file = join(root, "library.json");
	const store = new SavedTabs(file);
	await store.library("main", { action: "preferences", settings: { zoom: 100, remember: false, restore: false } });
	const tabs = [{ url: "https://person:password@example.org/shop?filter=shoes#items", title: "Store", active: true }];
	const command = { action: "saveWorkspace", name: "Shop", full: true, selected: [] } as const;
	const [item] = await store.workspaces({ ...command, selected: [] }, tabs);
	assert.equal(item.tabs[0].url, "https://example.org/shop?filter=shoes#items");
	const reopened = new SavedTabs(file);
	assert.deepEqual(await reopened.workspaces({ action: "workspaces" }), [item]);
	assert.ok(!("workspaces" in (await reopened.library("main", { action: "library" }))));
	await assert.rejects(
		reopened.workspaces({ ...command, name: "invalid", selected: [] }, [{ url: "file:///private", title: "Local" }]),
		/HTTP/,
	);
});

test("saving a workspace before the first frame preserves the current scroll position", async (t) => {
	const { run, human, url, evaluate } = await fixture(t);
	await run({ action: "navigate", url });
	const { active } = (await run({ action: "tabs" })).result as BrowserState;
	assert.equal(await evaluate("scrollTo(0,320); scrollY"), 320);
	const [saved] = (
		await human({
			action: "saveWorkspace",
			name: "Reading",
			selected: [{ id: active, url }],
			full: false,
		})
	).workspaces!;
	assert.deepEqual(saved.tabs[0].scroll, { x: 0, y: 320 });
	await human({ action: "restoreWorkspace", id: saved.id, revision: saved.revision });
	assert.equal((await human({ action: "evaluate", script: "scrollY" })).result, 320);
});

test("project workspaces survive restart and reopen pinned and sleeping tabs without replacing current work", async (t) => {
	const { url, run, human, state, engine, start, folder, requests } = await fixture(t);
	await run({ action: "navigate", url: `${url}one?token=private#section` });
	const first = (await state()).active;
	await human({ action: "pin", tab: first, pinned: true });
	await human({ action: "new", url: `${url}two` });
	await human({ action: "resize", width: 390, height: 844 });
	const selected = (await state()).tabs.map(({ id, url }) => ({ id, url }));
	const save = { action: "saveWorkspace", name: "Review", full: false, selected } as const;
	await assert.rejects(run(save), /owner/);
	const item = (await human(save)).workspaces![0];
	assert.deepEqual(
		item.tabs.map((t) => t.url),
		[`${url}one`, `${url}two`],
	);
	assert.equal(item.tabs[0].pinned, true);
	assert.equal(item.tabs[1].active, true);
	await assert.rejects(human(save), /unique/);
	await assert.rejects(human({ ...save, selected: [{ id: first, url }] }), /changed/);
	assert.deepEqual((await run({ action: "workspaces" }, { agent: false, project: "elsewhere" })).workspaces, []);
	await engine.close();
	const next = start();
	const scope = { folder, conversation: "second", project: "project", agent: false };
	const restored = (await next.run(scope, { action: "workspaces" })).workspaces![0];
	assert.equal(restored.revision, item.revision);
	await next.run(scope, { action: "navigate", url });
	const current = (await next.run(scope, { action: "state" })).state!.active;
	const cmd = { action: "restoreWorkspace", id: item.id, revision: item.revision } as const;
	await assert.rejects(next.run({ ...scope, agent: true }, cmd), /owner/);
	await next.run(scope, cmd);
	await next.run(scope, { action: "evaluate", script: "location.href" });
	const result = (await next.run(scope, { action: "state" })).state!;
	assert.equal(result.tabs.length, 3);
	assert.equal(result.tabs[0].sleeping, true);
	assert.equal(result.tabs[0].pinned, true);
	assert.equal(result.tabs[1].id, current);
	assert.equal(result.tabs[2].id, result.active);
	assert.deepEqual(result.viewport, { width: 390, height: 844 });
	assert.ok(!requests.includes("/one"));
	await next.run(scope, { action: "switch", tab: result.tabs[0].id });
	assert.equal((await next.run(scope, { action: "evaluate", script: "location.href" })).result, `${url}one`);
	const renamed = (await next.run(scope, { ...cmd, action: "renameWorkspace", name: "Review 2" })).workspaces![0];
	await assert.rejects(next.run(scope, cmd), /changed/);
	const updated = (
		await next.run(scope, {
			...save,
			name: renamed.name,
			replace: { id: renamed.id, revision: renamed.revision },
			selected: [{ id: current, url }],
		})
	).workspaces![0];
	assert.equal(updated.tabs.length, 1);
	assert.equal(updated.tabs[0].active, true);
	assert.deepEqual(
		(await next.run(scope, { action: "deleteWorkspace", id: updated.id, revision: updated.revision })).workspaces,
		[],
	);
	assert.equal((await next.run(scope, { action: "state" })).state!.tabs.length, 3);
});
