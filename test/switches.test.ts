import assert from "node:assert/strict";
import { test } from "node:test";
import { migrateBrowserSwitches } from "../contract.ts";

test("upgrading preserves disabled browser tools and respects disabled diagnostics", () => {
	const previous = ["manage", "diagnostics", "evaluate"];
	assert.deepEqual(migrateBrowserSwitches(previous, 1), [...previous, "debug", "checks"]);
	assert.deepEqual(migrateBrowserSwitches(["click"], 1), ["click"]);
	assert.deepEqual(migrateBrowserSwitches([], 1), []);
	assert.deepEqual(migrateBrowserSwitches(["debug"], 2), ["debug", "checks"]);
	assert.deepEqual(migrateBrowserSwitches(["tabs"], 2), ["tabs", "checks"]);
	assert.throws(() => migrateBrowserSwitches(["unknown"], 1));
});
