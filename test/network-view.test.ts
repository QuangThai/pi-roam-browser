import assert from "node:assert/strict";
import { test } from "node:test";
import { curlCommand, timingRows } from "../network-view.ts";

const detail = {
	url: "https://user:secret@example.org/items?token=private#section",
	method: "POST",
	request: { authorization: "hidden", cookie: "hidden", "content-type": "application/json" },
	payload: JSON.stringify({ name: "O'Neil", password: "[redacted]" }),
	response: {},
	body: "hidden",
};

test("cURL exports the sanitized URL and quotes apostrophes in JSON for POSIX shells", () => {
	const command = curlCommand(detail)!;
	assert.ok(command.endsWith("--url 'https://example.org/items'"));
	assert.ok(command.includes("O'\\''Neil"));
	assert.match(command, /redacted/);
	assert.doesNotMatch(command, /hidden|secret|private|section|token|cookie|authorization/);
});
test("cURL encodes form fields and declines unreadable payloads and unsupported methods", () => {
	const command = curlCommand({
		...detail,
		request: { "content-type": "application/x-www-form-urlencoded" },
		payload: '{"q":"a & b"}',
	});
	assert.ok(command?.includes("--data-raw 'q=a+%26+b'"));
	assert.equal(curlCommand({ ...detail, payload: "Unsupported body" }), undefined);
	assert.equal(curlCommand({ ...detail, method: "CUSTOM" }), undefined);
	assert.equal(curlCommand({ ...detail, url: "file:///test" }), undefined);
});
test("partial timings include measured zeroes without inventing download or total time", () => {
	assert.deepEqual(timingRows({ start: 123, wait: 0, firstByte: 2 }), [
		["Request to first byte", 0],
		["Time to first byte", 2],
	]);
});
