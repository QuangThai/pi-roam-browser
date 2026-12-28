import assert from "node:assert/strict";
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { copyFile, mkdtemp, readdir, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { replacePlugin } from "../scripts/install.mjs";

// Pi Roam's SSH plugin refuses to start on Windows. The browser only uses This device.
export const localServer = process.platform === "win32" ? { leaveOut: ["ssh"] } : {};

/** Exercise the real installer's staging and rollback on a disposable tree only. */
export async function upgradeFixture(t: TestContext, source: string) {
	const home = await mkdtemp(join(tmpdir(), "browser-upgrade-"));
	t.after(() => rm(home, { recursive: true, force: true, maxRetries: 3 }));
	const folder = join(home, "plugins", "browser");
	const files = readdirSync(source, { withFileTypes: true }).filter((entry) => entry.isFile());
	const prepare = (next: string) => {
		for (const file of files) copyFileSync(join(source, file.name), join(next, file.name));
	};
	replacePlugin(
		folder,
		(next) => writeFileSync(join(next, "previous"), "original"),
		() => {},
	);
	assert.throws(
		() =>
			replacePlugin(folder, prepare, () => {
				throw new Error("fixture apply failed");
			}),
		/fixture apply failed/,
	);
	assert.equal(readFileSync(join(folder, "previous"), "utf8"), "original");
	replacePlugin(folder, prepare, () => {
		assert.ok(!existsSync(join(folder, "previous")));
		for (const file of files)
			assert.ok(readFileSync(join(folder, file.name)).equals(readFileSync(join(source, file.name))), file.name);
	});
	await symlink(await realpath(join(source, "node_modules")), join(folder, "node_modules"), "junction");
	return realpath(folder);
}

// Pi forbids nested plugins: the built-ins live under the checkout's node_modules in a development install.
export async function pluginRoot(t: Pick<TestContext, "after">) {
	if (process.env.PI_BROWSER_RELEASE_ROOT) return realpath(process.env.PI_BROWSER_RELEASE_ROOT);
	const source = fileURLToPath(new URL("../", import.meta.url));
	const root = await realpath(await mkdtemp(join(tmpdir(), "pi-roam-browser-test-")));
	t.after(() => rm(root, { recursive: true, force: true }));
	for (const name of await readdir(source)) {
		if (/\.(tsx?|css)$/.test(name) || name === "plugin.json" || name === "package.json") {
			await copyFile(join(source, name), join(root, name));
		}
	}
	await symlink(join(source, "node_modules"), join(root, "node_modules"), "junction");
	return root;
}
