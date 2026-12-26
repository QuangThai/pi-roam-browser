import assert from "node:assert/strict";
import { test } from "node:test";
import { type Mark, position, rectangle, visibleArea } from "../markup.ts";

test("editor maps zoomed and scrolled pointer locations to source pixels, clamped at crop edges", () => {
	const box = { x: -50, y: 100, width: 800, height: 400 };
	const crop = { x: 10, y: 20, width: 400, height: 200 };
	assert.deepEqual(position(350, 300, box, crop), { x: 210, y: 120 });
	assert.deepEqual(position(-80, 600, box, crop), { x: 10, y: 220 });
});
test("undoing nested reverse crops restores the previous source region", () => {
	const original = { x: 0, y: 0, width: 900, height: 700 };
	const first: Mark = {
		tool: "Crop",
		color: "red",
		weight: 4,
		text: "",
		points: [
			{ x: 700, y: 500 },
			{ x: 50, y: 40 },
		],
	};
	const next = {
		...first,
		points: [
			{ x: 60, y: 80 },
			{ x: 300, y: 200 },
		],
	};
	assert.deepEqual(visibleArea(original, [first, next]), { x: 60, y: 80, width: 240, height: 120 });
	assert.deepEqual(visibleArea(original, [first]), { x: 50, y: 40, width: 650, height: 460 });
	assert.deepEqual(visibleArea(original, []), original);
	assert.deepEqual(rectangle({ x: 2, y: 8 }, { x: 6, y: 4 }), { x: 2, y: 4, width: 4, height: 4 });
});
