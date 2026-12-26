import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import type { Command } from "./protocol.ts";

// Playwright's short element IDs can repeat in other tabs or documents.
const snapshots = new WeakMap<Page, { id: string; signal?: AbortSignal; refs: Set<string> }>();
export function forgetTargets(page: Page) {
	snapshots.delete(page);
}
export function agentLocator(page: Page, selector: string, signal?: AbortSignal) {
	if (!selector.startsWith("pi-ref:")) return page.locator(selector);
	const snapshot = snapshots.get(page);
	const [, id, ref, extra] = selector.split(":");
	if (!snapshot || extra !== undefined || id !== snapshot.id || signal !== snapshot.signal || !snapshot.refs.has(ref))
		throw new Error("Element reference expired. Read the page again with refs enabled.");
	return page.getByRef(ref);
}
export async function readPage(page: Page, command: Extract<Command, { action: "read" }>, signal?: AbortSignal) {
	const { waitFor, state = "visible", timeout = 5000 } = command;
	if (waitFor) await agentLocator(page, waitFor, signal).waitFor({ state, timeout, signal });
	signal?.throwIfAborted();
	if (!command.refs) return page.ariaSnapshot({ signal });
	const snapshot = { id: randomUUID(), signal, refs: new Set<string>() };
	snapshots.set(page, snapshot);
	const text = await page.ariaSnapshot({ mode: "ai", signal, timeout });
	if (snapshots.get(page) !== snapshot) throw new Error("Page changed. Read it again.");
	return text.replace(/\[ref=((?:f\d+)?e\d+)\]/g, (_, ref: string) => {
		snapshot.refs.add(ref);
		return `[ref=pi-ref:${snapshot.id}:${ref}]`;
	});
}
