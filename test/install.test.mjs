import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { replacePlugin } from "../scripts/install.mjs";

test("deployment only replaces the installed tree after a complete copy and restores it on failed apply", (t) => {
	const root = mkdtempSync(join(tmpdir(), "roam-deploy-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const folder = join(root, "plugins", "browser");
	const write = (value) => (next) => writeFileSync(join(next, "version"), value);
	const read = () => readFileSync(join(folder, "version"), "utf8");
	const fail = () => {
		throw new Error("interrupted");
	};
	assert.throws(() => replacePlugin(folder, write("new"), fail), /interrupted/);
	assert.ok(!existsSync(folder));
	replacePlugin(folder, write("old"), () => {});
	assert.throws(() => replacePlugin(folder, fail, () => {}), /interrupted/);
	assert.equal(read(), "old");
	assert.throws(() => replacePlugin(folder, write("new"), fail), /interrupted/);
	assert.equal(read(), "old");
	replacePlugin(folder, write("new"), () => assert.equal(read(), "new"));
	assert.equal(read(), "new");
});
