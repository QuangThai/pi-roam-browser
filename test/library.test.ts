import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { SavedTabs } from "../saved-tabs.ts";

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
