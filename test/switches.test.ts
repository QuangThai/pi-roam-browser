import assert from "node:assert/strict";
import { test } from "node:test";
import { migrateBrowserSwitches } from "../contract.ts";

test("upgrading preserves disabled browser tools and respects disabled diagnostics", () => {
	const previous = ["manage", "diagnostics", "evaluate"];
	assert.deepEqual(migrateBrowserSwitches(previous, 1), [...previous, "debug"]);
	assert.deepEqual(migrateBrowserSwitches(["click"], 1), ["click"]);
	assert.deepEqual(migrateBrowserSwitches([], 1), []);
	assert.throws(() => migrateBrowserSwitches(["unknown"], 1));
});
