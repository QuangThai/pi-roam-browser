import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Page } from "playwright";
import { Tab, viewport } from "../tab.ts";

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
	frame(sessions[0], "private");
	tab.stop();
	frame(sessions[0], "late");
	assert.equal(tab.frame, undefined);
	await tab.watch();
	frame(sessions[1], "current");
	const revision = tab.revision;
	frame(sessions[0], "stale");
	frame(sessions[1], "current");
	assert.equal(tab.revision, revision);
	assert.equal(tab.frame, "current");
	frame(sessions[1], "current", 10);
	assert.ok(tab.revision > revision);
	assert.equal(tab.scroll?.y, 10);
});
