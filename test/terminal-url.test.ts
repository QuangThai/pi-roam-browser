import assert from "node:assert/strict";
import test from "node:test";
import { localLinks } from "../terminal-url.ts";

test("terminal links preserve paths and map to the printed characters", () => {
	const line = "Local: http://localhost:5173/app?q=2#intro (127.0.0.1:3000) https://[::1]:8080/";
	assert.deepEqual(
		[...localLinks(line)].map(({ start, end, url }) => [line.slice(start, end), url]),
		[
			["http://localhost:5173/app?q=2#intro", "http://localhost:5173/app?q=2#intro"],
			["127.0.0.1:3000", "http://127.0.0.1:3000"],
			["https://[::1]:8080/", "https://[::1]:8080/"],
		],
	);
});
test("terminal links skip nonlocal hosts, credentials, other schemes and invalid ports", () => {
	for (const line of [
		"localhost",
		"https://localhost.example.org",
		"https://localhost:3000@evil.test",
		"ftp://localhost:3000",
		"http://user@localhost:3000",
		"192.168.1.2:8080",
		"localhost:99999",
		"localhost:0",
		"http://localhost:123abc",
		"http://localhost\\@evil.test",
	])
		assert.deepEqual([...localLinks(line)], [], line);
});
