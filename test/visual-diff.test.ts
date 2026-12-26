import assert from "node:assert/strict";
import { test } from "node:test";
import { delta, difference, newEntries, type Pixels, percentText } from "../visual-diff.ts";

function picture(width: number, height: number, color = [255, 255, 255, 255]): Pixels {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let i = 0; i < data.length; i++) data[i] = color[i % 4];
	return { width, height, data };
}
function paint(target: Pixels, x: number, y: number, width: number, height: number, color: number[]) {
	for (let row = y; row < y + height; row++)
		for (let column = x; column < x + width; column++)
			target.data.set([...color, 255], (row * target.width + column) * 4);
	return target;
}
function compare(before: Pixels, after: Pixels, threshold = 1, ignore = [] as Parameters<typeof difference>[2]) {
	const result = delta(before, after);
	assert.ok(result.values);
	return difference({ ...result, values: result.values }, threshold, ignore);
}

test("counts exactly the changed pixels and bounds separate areas, largest first", () => {
	const after = paint(paint(picture(100, 50), 10, 5, 20, 10, [0, 0, 0]), 80, 40, 3, 2, [255, 0, 0]);
	const result = compare(picture(100, 50), after);
	assert.equal(result.changed, 206);
	assert.equal(result.compared, 5000);
	assert.equal(result.percent, 4.12);
	assert.deepEqual(result.regions, [
		{ x: 10, y: 5, width: 20, height: 10 },
		{ x: 80, y: 40, width: 3, height: 2 },
	]);
	assert.equal(result.mask[5 * 100 + 10], 1);
	assert.equal(result.mask[5 * 100 + 9], 0);
	assert.equal(percentText(result), "4.1% changed");
	assert.equal(percentText(compare(after, after)), "No change");
});

test("the threshold drops small colour shifts, and one channel is enough to pass it", () => {
	const before = picture(10, 10, [100, 100, 100, 255]);
	const after = paint(picture(10, 10, [100, 100, 100, 255]), 0, 0, 10, 1, [100, 100, 126]);
	assert.equal(compare(before, after, 10).changed, 10);
	assert.equal(compare(before, after, 11).changed, 0);
	assert.equal(compare(before, after, 0).changed, 10);
});

test("ignored areas count neither as changed nor as compared, even beyond the edge or overlapping", () => {
	const after = paint(paint(picture(100, 50), 0, 0, 10, 10, [0, 0, 0]), 90, 40, 10, 10, [0, 0, 0]);
	const ignore = [
		{ x: 85, y: 35, width: 40, height: 40 },
		{ x: 90, y: 40, width: 5, height: 5 },
	];
	const result = compare(picture(100, 50), after, 1, ignore);
	assert.equal(result.changed, 100);
	assert.equal(result.compared, 5000 - 15 * 15);
	const all = compare(picture(100, 50), after, 1, [{ x: 0, y: 0, width: 100, height: 50 }]);
	assert.equal(all.percent, 0);
	assert.equal(percentText(all), "Nothing compared");
});

test("pictures of different sizes keep their scale and count what only one covers", () => {
	const result = compare(picture(100, 50), picture(80, 60));
	assert.equal(result.compared, 6000);
	assert.equal(result.changed, 6000 - 80 * 50);
	assert.equal(compare(picture(100, 50), picture(100, 50)).changed, 0);
});

test("a tiny change is never rounded to none, nor an almost full one to all", () => {
	assert.equal(percentText({ changed: 1, compared: 100_000, percent: 0.001 }), "<0.1% changed");
	assert.equal(percentText({ changed: 99_999, compared: 100_000, percent: 99.999 }), ">99.9% changed");
	assert.equal(percentText({ changed: 10, compared: 10, percent: 100 }), "100.0% changed");
});

test("known problems stay known when their line or query moves, and new ones are listed once", () => {
	const before = [
		"TypeError: x is undefined\n    at http://localhost/app.js:10:4",
		"GET 404 image http://localhost/a.png",
		"Failed in http://localhost/app.js?v=1:3:9",
	];
	const after = [
		"TypeError: x is undefined\n    at http://localhost/app.js:12:4",
		"GET 404 image http://localhost/a.png",
		"Failed in http://localhost/app.js?v=2:8:1",
		"GET 500 fetch http://localhost/a",
		"GET 500 fetch http://localhost/a",
	];
	assert.deepEqual(newEntries(before, after), ["GET 500 fetch http://localhost/a"]);
});
