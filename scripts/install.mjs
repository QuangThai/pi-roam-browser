import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

// Stage outside the plugin search path and keep the previous tree until apply succeeds.
export function replacePlugin(folder, prepare, apply) {
	const plugins = dirname(folder);
	mkdirSync(plugins, { recursive: true });
	const stage = mkdtempSync(join(dirname(plugins), ".pi-browser-"));
	const next = join(stage, "next");
	const previous = join(stage, "previous");
	let preserve = false;
	try {
		mkdirSync(next);
		prepare(next);
		const replacing = existsSync(folder);
		if (replacing) renameSync(folder, previous);
		let installed = false;
		try {
			renameSync(next, folder);
			installed = true;
			apply();
		} catch (error) {
			try {
				if (installed) renameSync(folder, next);
				if (replacing) renameSync(previous, folder);
			} catch (rollback) {
				preserve = true;
				throw new AggregateError([error, rollback], `Could not roll back. Recovery files kept at ${stage}`);
			}
			throw error;
		}
	} finally {
		if (!preserve) rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
	}
}
