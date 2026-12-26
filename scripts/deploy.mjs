// Puts this checkout into the Pi people work with, and applies it when that Pi runs:
//   npm run deploy [-- <name of the Pi>]   ("default" without one)
// A copy rather than an install: Pi installs through links, which Windows refuses without Developer Mode.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { replacePlugin } from "./install.mjs";
import { nodeForPi } from "./pi-node.mjs";

const PI = process.argv[2] ?? "default";
const NAME = "quangthai.browser";
/** What the server loads from node_modules as it runs. Everything else is built into the plugin. */
const PACKAGES = ["axe-core", "playwright", "playwright-core"];
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const node = nodeForPi();

function pi(args, stdio = "pipe") {
	const bin = join(root, "node_modules", "@earendil-works", "pi-roam", "dist", "pi-roam.js");
	return spawnSync(node, [bin, ...args, "--pi", PI], { encoding: "utf8", stdio });
}

for (const name of PACKAGES)
	if (!existsSync(join(root, "node_modules", name)))
		throw new Error(`${name} is missing: run npm ci --ignore-scripts`);

// The Pi's own folder comes first, before the one all Pis share.
const plugins = /^plugins\s+(.+?)\s*$/m.exec(pi(["paths"]).stdout ?? "")?.[1];
if (!plugins) throw new Error(`The plugins folder of ${PI} is unknown`);
const folder = join(plugins, NAME.replace(".", "-"));
if (existsSync(folder)) {
	const manifest = join(folder, "plugin.json");
	if (!existsSync(manifest) || JSON.parse(readFileSync(manifest, "utf8")).name !== NAME)
		throw new Error(`${folder} is not this plugin`);
}
replacePlugin(
	folder,
	(next) => {
		for (const file of readdirSync(root))
			if (/\.(tsx?|css|md)$/.test(file) || ["plugin.json", "package.json", "LICENSE"].includes(file))
				cpSync(join(root, file), join(next, file));
		for (const name of PACKAGES)
			cpSync(join(root, "node_modules", name), join(next, "node_modules", name), { recursive: true });
	},
	() => {
		if (/^running/m.test(pi(["status"]).stdout ?? "")) {
			const result = pi(["apply"]);
			process.stdout.write(result.stdout ?? "");
			process.stderr.write(result.stderr ?? "");
			// Pi can report a failed facet and still exit successfully with "applied".
			if (/\bfailed:\s*quangthai\.browser\b/i.test(`${result.stdout}\n${result.stderr}`) || result.status !== 0)
				throw new Error("Pi apply failed. Check the plugin status before retrying.");
			return;
		}
		console.log("Pi isn't running: it loads the plugin when it starts.");
	},
);
console.log(`Copied to ${folder}`);
