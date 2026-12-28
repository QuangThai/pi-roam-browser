import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { SavedTabs } from "../saved-tabs.ts";

test("failed library edits never leak into reads or a later successful snapshot", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "pi-library-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const file = join(root, "library.json");
	const store = new SavedTabs(file);
	await store.load();
	store.visit("chat", "https://example.org/one");
	const read = (source: SavedTabs) => source.library("chat", { action: "library" });
	const original = await read(store);
	await store.write();
	await mkdir(`${file}.new`);
	const device = {
		action: "device",
		device: { name: "Trail phone", width: 411, height: 844 },
		remove: false,
	} as const;
	const rejected = [
		store.library("chat", device),
		store.library("chat", { action: "bookmark", url: "https://example.org", title: "Sample", remove: false }),
		store.library("chat", { action: "forget" }),
		store.library("chat", { action: "device", device: { ...device.device, name: "Tablet" }, remove: false }),
		store.workspaces({ action: "saveWorkspace", name: "Review", full: false, selected: [] }, [
			{ title: "Page", url: "https://example.org/" },
		]),
		store.workflows({
			action: "workflows",
			tab: "1",
			save: { name: "Review", start: "https://example.org/", steps: [{ kind: "manual" }] },
		}),
	];
	await Promise.all(rejected.map((operation) => assert.rejects(operation, /Could not save/)));
	assert.deepEqual(await read(store), original);
	await rmdir(`${file}.new`);
	await store.library("chat", device);
	const restarted = new SavedTabs(file);
	assert.deepEqual(await read(restarted), { ...original, devices: [device.device] });
	assert.deepEqual(await restarted.workspaces({ action: "workspaces" }), []);
	assert.deepEqual(await restarted.workflows({ action: "workflows", tab: "1" }), []);
});

test("queued saves keep both edits and retry an identical failed snapshot", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "pi-library-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const file = join(root, "store.json");
	const store = new SavedTabs(file);
	await store.load();
	const tabs = [{ id: "one", title: "Page", url: "https://example.org/" }];
	store.set("chat", tabs);
	await mkdir(`${file}.new`);
	await store.write();
	await rmdir(`${file}.new`);
	await store.write();
	const reopened = new SavedTabs(file);
	await reopened.load();
	assert.deepEqual(reopened.get("chat"), tabs);
	const add = (name: string) =>
		store.library("chat", { action: "device", device: { name, width: 390, height: 844 }, remove: false });
	await Promise.all([add("First"), store.write(), add("Second")]);
	const result = await new SavedTabs(file).library("chat", { action: "library" });
	assert.deepEqual(
		result.devices.map((d) => d.name),
		["First", "Second"],
	);
});

test("upgrades legacy tab files without losing tabs and excludes URL credentials from the library", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "pi-library-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const file = join(root, "project.tabs.json");
	const tab = { id: "old", title: "Saved", url: "http://localhost:5173/", active: true };
	await writeFile(file, JSON.stringify([{ conversation: "chat", tabs: [tab] }]));
	const store = new SavedTabs(file);
	await store.load();
	assert.deepEqual(store.get("chat"), [tab]);
	store.visit("chat", "https://user:secret@example.com/page?token=secret#part");
	store.visit("chat", "https://example.com/page?token=2");
	await store.library("chat", {
		action: "bookmark",
		title: "Login",
		url: "https://user:secret@example.com/login#start",
		remove: false,
	});
	const next = new SavedTabs(file);
	const library = await next.library("chat", { action: "library" });
	assert.deepEqual(next.get("chat"), [tab]);
	assert.deepEqual(library.bookmarks, [{ url: "https://example.com/login#start", title: "Login" }]);
	assert.deepEqual(
		library.history.map((item) => item.url),
		["https://example.com/page"],
	);
	await assert.rejects(
		next.library("chat", { action: "bookmark", title: "Bad", url: "file:///test", remove: false }),
		/web pages/,
	);
});

test("tab storage strips HTTP credentials on save and legacy restore", async (t) => {
	const root = await mkdtemp(join(tmpdir(), "pi-library-"));
	t.after(() => rm(root, { recursive: true, force: true }));
	const path = join(root, "tabs.json");
	const entry = { id: "one", title: "Page", url: "https://user:private@example.org/app?q=1#route" };
	await writeFile(path, JSON.stringify([{ conversation: "main", tabs: [entry] }]));
	const store = new SavedTabs(path);
	await store.load();
	assert.equal(store.get("main")[0].url, "https://example.org/app?q=1#route");
	store.set("other", [entry]);
	await store.write();
	assert.doesNotMatch(await readFile(path, "utf8"), /user:private/);
});
