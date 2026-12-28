import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Page } from "playwright";
import { Tab, viewport } from "../tab.ts";

test("a screencast racing navigation retries on the next poll without hiding other failures", async (t) => {
	let attempts = 0;
	let detached = 0;
	let closed = false;
	const page = Object.assign(new EventEmitter(), {
		viewportSize: () => viewport,
		isClosed: () => closed,
		context: () => ({
			newCDPSession: async () =>
				Object.assign(new EventEmitter(), {
					async send(method: string) {
						if (method !== "Page.startScreencast") return;
						attempts++;
						if (attempts === 3) throw new Error("Unexpected stream failure");
						if (attempts !== 2)
							throw new Error("Protocol error (Page.startScreencast): Not attached to an active page");
					},
					async detach() {
						detached++;
					},
				}),
		}),
	});
	const tab = new Tab(
		page as unknown as Page,
		() => false,
		() => {},
	);
	t.after(() => tab.stop());
	await tab.watch();
	assert.equal(detached, 1);
	assert.equal(attempts, 1);
	await tab.watch();
	await tab.watch();
	assert.equal(attempts, 2);
	tab.stop();
	await assert.rejects(tab.watch(), /Unexpected stream failure/);
	await tab.watch();
	await assert.rejects(tab.watch(), /Not attached/);
	tab.stop();
	closed = true;
	await assert.rejects(tab.watch(), /Not attached/);
});

test("a detached screencast cannot put an old frame back, and identical pixels retain their revision until scroll changes", async (t) => {
	const sessions: EventEmitter[] = [];
	const page = Object.assign(new EventEmitter(), {
		viewportSize: () => viewport,
		context: () => ({
			newCDPSession: async () => {
				const session = Object.assign(new EventEmitter(), { send: async () => {}, detach: async () => {} });
				sessions.push(session);
				return session;
			},
		}),
	});
	const tab = new Tab(
		page as unknown as Page,
		() => false,
		() => {},
	);
	t.after(() => tab.stop());
	function frame(session: EventEmitter, data: string, scrollOffsetY = 0) {
		session.emit("Page.screencastFrame", {
			data,
			sessionId: 1,
			metadata: { deviceWidth: viewport.width, deviceHeight: viewport.height, scrollOffsetX: 0, scrollOffsetY },
		});
	}
	await tab.watch();
	// The metadata already describes the target viewport while the JPEG still
	// contains the previous narrow surface. It must never reach the viewer.
	const stale = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 230, 1, 60]).toString("base64");
	frame(sessions[0], stale);
	assert.equal(tab.frame, undefined);
	frame(sessions[0], "private");
	tab.stop();
	frame(sessions[0], "late");
	assert.equal(tab.frame, undefined);
	await tab.watch();
	frame(sessions[1], "current");
	const revision = tab.revision;
	frame(sessions[1], stale);
	assert.equal(tab.frame, "current");
	assert.equal(tab.revision, revision);
	frame(sessions[0], "stale");
	frame(sessions[1], "current");
	assert.equal(tab.revision, revision);
	assert.equal(tab.frame, "current");
	frame(sessions[1], "current", 10);
	assert.ok(tab.revision > revision);
	assert.equal(tab.scroll?.y, 10);

	// A position read may finish after a switch. Its result belongs only
	// to the exact frame being checked, even when the new JPEG is identical.
	let now = Date.now();
	t.mock.method(Date, "now", () => now);
	const pending = Promise.withResolvers<{ x: number; y: number }>();
	const read = t.mock.method(tab, "liveScroll", () => pending.promise);
	tab.interact();
	now += 500;
	await tab.watch();
	await tab.watch();
	assert.equal(read.mock.callCount(), 1);
	tab.stop();
	await tab.watch();
	frame(sessions[2], "current", 10);
	pending.resolve({ x: 0, y: 320 });
	await pending.promise;
	await tab.watch();
	assert.equal(tab.frame, "current");
	assert.equal(sessions.length, 3);

	tab.interact();
	now += 500;
	await tab.watch();
	await pending.promise;
	assert.equal(tab.frame, undefined);
	assert.equal(tab.scroll, undefined);
	await tab.watch();
	frame(sessions[2], "late", 10);
	frame(sessions[3], "recovered", 320);
	assert.equal(tab.frame, "recovered");
	assert.deepEqual(tab.scroll, { x: 0, y: 320 });
	now += 1000;
	await tab.watch();
	assert.equal(read.mock.callCount(), 2);
});
