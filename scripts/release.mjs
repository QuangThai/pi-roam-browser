import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const pkg = read("package.json");
const lock = read("package-lock.json");
const plugin = read("plugin.json");
const version = pkg.version;
assert.equal(process.env.PI_BROWSER_SCENARIOS, undefined, "Unset PI_BROWSER_SCENARIOS for a full release run");
assert.notEqual(process.env.PI_BROWSER_VISUAL, "record", "Do not record references during release verification");
assert.equal(pkg.name, "pi-roam-browser");
assert.equal(pkg.private, true);
assert.equal(plugin.name, "quangthai.browser");
assert.equal(readFileSync("README.md", "utf8").split(/\r?\n/)[0], `# ${plugin.title}`);
for (const item of [lock, lock.packages[""], plugin]) assert.equal(item.version, version);
assert.deepEqual(pkg.dependencies, lock.packages[""].dependencies);
assert.deepEqual(Object.keys(pkg.dependencies).sort(), [...pkg.chord.external].sort());
assert.ok(readFileSync("plugin.ts", "utf8").includes(`browserVersion = "${version}"`));
assert.ok(readFileSync("CHANGELOG.md", "utf8").split(/\r?\n/).includes(`## [${version}]`));

const scratch = mkdtempSync(join(tmpdir(), "pi-browser-release-"));
const npm = (args, options) =>
	execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: "inherit", ...options });
try {
	const [pack] = JSON.parse(
		npm(["pack", "--ignore-scripts", "--json", "--pack-destination", scratch], { stdio: "pipe", encoding: "utf8" }),
	);
	const expected = [
		"LICENSE",
		"README.md",
		"CHANGELOG.md",
		"SECURITY.md",
		"package.json",
		"plugin.json",
		"tsconfig.json",
		...readdirSync(".").filter((name) => /\.(tsx?|css)$/.test(name)),
	];
	assert.deepEqual(pack.files.map((f) => f.path).sort(), expected.sort(), "Unexpected or missing package files");
	const file = `${pkg.name}-${version}.tgz`;
	assert.equal(pack.filename, file);
	const archive = join(scratch, file);
	execFileSync("tar", ["-xzf", archive, "-C", scratch]);
	const staged = join(scratch, "package");
	for (const name of expected)
		assert.ok(readFileSync(join(staged, name)).equals(readFileSync(name)), `Changed in package: ${name}`);
	// Use the checkout lock for a clean runtime install outside the source tree.
	copyFileSync("package-lock.json", join(staged, "package-lock.json"));
	npm(["ci", "--omit=dev", "--ignore-scripts", "--no-fund", "--no-audit"], { cwd: staged });
	for (const [name, pin] of Object.entries(pkg.dependencies))
		assert.equal(read(join(staged, "node_modules", name, "package.json")).version, pin);
	console.log(`Testing ${file} (${expected.length} files)`);
	npm(["run", "test:e2e"], { env: { ...process.env, PI_BROWSER_RELEASE_ROOT: staged } });
	const digest = createHash("sha256").update(readFileSync(archive)).digest("hex");
	mkdirSync("dist", { recursive: true });
	copyFileSync(archive, join("dist", file));
	writeFileSync(join("dist", `${file}.sha256`), `${digest}  ${file}\n`);
	console.log(`Verified dist/${file} · SHA-256 ${digest}`);
} finally {
	rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
