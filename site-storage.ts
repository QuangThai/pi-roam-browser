import { createHmac, randomBytes } from "node:crypto";
import type { Page } from "playwright";
import type { Command, StorageItem, StorageView } from "./protocol.ts";

type StorageCommand = Extract<Command, { action: "storage" }>;
const secret = randomBytes(32);
const stale = "This item changed. Refresh the list and try again.";
const sensitive =
	/auth|token|cookie|session|password|passwd|secret|credential|key[-_]?id|api[-_]?key|private|csrf|jwt|bearer|refresh|access[-_]?key|^sid$/i;

export async function siteStorage(page: Page, command: StorageCommand, check: () => void): Promise<StorageView> {
	const { area, url, change, offset = 0, query = "" } = command;
	const scope = createHmac("sha256", secret)
		.update(JSON.stringify([command.tab, url, area]))
		.digest();
	// An opaque revision binds each action to the exact entry last shown, including its value.
	function revision(...parts: unknown[]) {
		return createHmac("sha256", scope).update(JSON.stringify(parts)).digest("base64url");
	}
	function view(items: StorageItem[]) {
		const needle = query.trim().toLowerCase();
		const matches = items.filter((item) =>
			[item.key, item.cookie?.domain, item.cookie?.path].some((s) => s?.toLowerCase().includes(needle)),
		);
		matches.sort((a, b) => a.key.localeCompare(b.key));
		return { items: matches.slice(offset, offset + 50), total: matches.length };
	}
	const session = await page.context().newCDPSession(page);
	try {
		check();
		if (area === "cookies") {
			async function list() {
				const { cookies } = await session.send("Network.getCookies", { urls: [url] });
				return cookies.map(
					({
						name,
						value,
						domain,
						path,
						expires,
						secure,
						httpOnly,
						sameSite,
						partitionKey,
						partitionKeyOpaque,
					}) => {
						const cookie = {
							domain,
							path,
							expires,
							secure,
							httpOnly,
							sameSite,
							partitioned: !!partitionKey || !!partitionKeyOpaque,
						};
						return { key: name, id: revision(name, cookie, value, partitionKey), cookie };
					},
				);
			}
			const items = await list();
			if (!change) return view(items);
			if (change.kind !== "delete") throw new Error("Cookie values are private.");
			const item = items.find((row) => row.id === change.id);
			if (!item) throw new Error(stale);
			const { domain, path, partitioned } = item.cookie;
			if (
				partitioned ||
				items.some(
					(other) =>
						other !== item &&
						other.key === item.key &&
						other.cookie.domain === domain &&
						other.cookie.path === path,
				)
			)
				throw new Error("Partitioned or ambiguous cookies are read-only.");
			check();
			await session.send("Network.deleteCookies", { name: item.key, domain, path });
			const remaining = await list();
			if (remaining.some((row) => row.id === item.id))
				throw new Error("The cookie is still present. Refresh the list.");
			return view(remaining);
		}
		const { frameTree } = await session.send("Page.getFrameTree");
		const { storageKey } = await session.send("Storage.getStorageKeyForFrame", { frameId: frameTree.frame.id });
		if (new URL(storageKey).origin !== new URL(url).origin) throw new Error("Storage origin changed.");
		const storageId = { storageKey, isLocalStorage: area === "local" };
		async function listItems() {
			const { entries } = await session.send("DOMStorage.getDOMStorageItems", { storageId });
			return entries.map(([key, value]) => ({
				value,
				item: {
					key: key.slice(0, 1024),
					id: revision(key, value),
					length: value.length,
					locked:
						key.length > 1024 ||
						value.length > 16384 ||
						sensitive.test(key) ||
						sensitive.test(value) ||
						/[\w-]{32,}|@/.test(value),
				},
				key,
			}));
		}
		check();
		const rows = await listItems();
		check();
		if (!change) return view(rows.map((r) => r.item));
		if (change.kind === "add") {
			if (rows.some((r) => r.key === change.key)) throw new Error("This key already exists.");
			await session.send("DOMStorage.setDOMStorageItem", { storageId, key: change.key, value: change.value });
		} else {
			const row = rows.find((r) => r.item.id === change.id);
			if (!row) throw new Error(stale);
			if (change.kind === "delete")
				await session.send("DOMStorage.removeDOMStorageItem", { storageId, key: row.key });
			else {
				if (row.item.locked) throw new Error("This value is protected or too large.");
				if (change.kind === "read") return { items: [], total: 0, value: row.value };
				await session.send("DOMStorage.setDOMStorageItem", { storageId, key: row.key, value: change.value });
			}
		}
		return view((await listItems()).map((r) => r.item));
	} finally {
		await session.detach().catch(() => {});
	}
}
