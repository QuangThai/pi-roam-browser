import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { arr, bool, checkValue, int, num, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";

import { type Command, Device, type Library, Preferences, TabGroup, Workflow, Workspace } from "./protocol.ts";

const SavedTab = obj({
	group: opt(TabGroup),
	scroll: opt(obj({ x: num(), y: num() })),
	pinned: opt(bool()),
	id: str({ min: 1, max: 128 }),
	url: str({ max: 65536 }),
	title: str(),
	active: opt(bool()),
	/** The size it was fixed to. None: it follows the pane. */
	viewport: opt(obj({ width: int({ min: 100, max: 4096 }), height: int({ min: 100, max: 4096 }) })),
});
const Saved = arr(obj({ conversation: str(), tabs: arr(SavedTab) }));
const Store = obj({
	workspaces: opt(arr(Workspace)),
	workflows: opt(arr(Workflow)),
	tabs: Saved,
	bookmarks: arr(obj({ url: str(), title: str() })),
	history: arr(obj({ url: str(), conversation: str(), time: int() })),
	devices: arr(Device),
	settings: Preferences,
});
type Data = Omit<Static<typeof Store>, "tabs">;
function web(value: string) {
	if (!URL.canParse(value) || !isWebPage(value)) return;
	const url = new URL(value);
	url.username = url.password = "";
	return url;
}
export type SavedTab = Static<typeof SavedTab>;

// Restore routes (including SPA fragments), never embedded HTTP credentials.
function restorable(tabs: SavedTab[]): SavedTab[] {
	return tabs.flatMap((tab) => {
		const url = web(tab.url);
		return url ? [{ ...tab, url: url.href }] : [];
	});
}

/** Conversations are never reported as deleted, so only the ones used last are kept. */
const KEPT = 100;

export function isWebPage(url: string) {
	return /^https?:/.test(url);
}

/** The tabs each conversation of a project had open, in a file that outlives Chromium and Pi Roam. */
export class SavedTabs {
	private data: Data = {
		bookmarks: [],
		history: [],
		devices: [],
		settings: { zoom: 100, restore: true, remember: true },
	};

	get settings() {
		return this.data.settings;
	}
	get devices() {
		return this.data.devices;
	}
	workspace(ref: Pick<Workspace, "id" | "revision">) {
		const item = this.data.workspaces?.find((w) => w.id === ref.id && w.revision === ref.revision);
		if (!item) throw new Error("Workspace changed. Reopen the list and try again.");
		return item;
	}
	async workspaces(
		command: Extract<Command, { action: "workspaces" | "saveWorkspace" | "renameWorkspace" | "deleteWorkspace" }>,
		snapshot?: Workspace["tabs"],
	) {
		await this.load();
		const previous = this.data.workspaces ?? [];
		if (command.action === "workspaces") return previous;
		const ref = command.action === "saveWorkspace" ? command.replace : command;
		const old = ref ? this.workspace(ref) : undefined;
		const next = previous.filter((w) => w !== old);
		if (command.action !== "deleteWorkspace") {
			const name = command.name.trim();
			if (!name || next.some((w) => w.name.toLowerCase() === name.toLowerCase()))
				throw new Error("Choose a unique workspace name.");
			const full = command.action === "saveWorkspace" ? command.full : old!.full;
			const tabs = command.action === "saveWorkspace" ? snapshot : old!.tabs;
			if (!tabs?.length || tabs.length > 50) throw new Error("Select 1 to 50 web tabs.");
			const cleaned = tabs.map((t) => {
				const page = web(t.url);
				if (!page) throw new Error("Only HTTP and HTTPS pages can be saved.");
				return { ...t, url: full ? page.href : page.origin + page.pathname };
			});
			next.unshift({
				name,
				full,
				tabs: cleaned,
				id: old?.id ?? randomUUID(),
				revision: randomUUID(),
				updated: Date.now(),
			});
		}
		if (next.length > 30 || JSON.stringify(next).length > 1000000)
			throw new Error("Workspace limit reached. Remove a workspace or select fewer tabs.");
		this.data.workspaces = next;
		await this.write();
		if (!this.written) {
			if (this.data.workspaces === next) this.data.workspaces = previous;
			throw new Error("Could not save workspaces.");
		}
		return next;
	}
	visit(conversation: string, value: string) {
		if (!this.settings.remember) return;
		const page = web(value);
		if (!page) return;
		const url = page.origin + page.pathname;
		if (url.length > 4096) return;
		this.data.history = [
			{ conversation, url, time: Date.now() },
			...this.data.history.filter((item) => item.conversation !== conversation || item.url !== url),
		].slice(0, 300);
	}
	async library(conversation: string, command: Command): Promise<Library> {
		await this.load();
		const data = this.data;
		const previous = data.settings;
		const sessions = this.conversations;
		switch (command.action) {
			case "bookmark": {
				const url = web(command.url)?.href;
				if (!url) throw new Error("Only web pages can be bookmarked.");
				const rest = data.bookmarks.filter((b) => b.url !== url);
				if (!command.remove && rest.length >= 200) throw new Error("Remove a bookmark first (200 maximum).");
				data.bookmarks = command.remove ? rest : [{ url, title: command.title }, ...rest];
				break;
			}
			case "forget":
				data.history = data.history.filter(
					(h) => h.conversation !== conversation || (command.url !== undefined && command.url !== h.url),
				);

				break;
			case "preferences":
				data.settings = command.settings;
				if (!data.settings.restore) this.conversations = new Map();
				break;
			case "device": {
				const name = command.device.name.trim();
				if (!name) throw new Error("Enter a device name.");
				const rest = data.devices.filter((d) => d.name.toLowerCase() !== name.toLowerCase());
				if (!command.remove && rest.length >= 12) throw new Error("Remove a device first (12 maximum).");
				data.devices = command.remove ? rest : [...rest, { ...command.device, name }];
				break;
			}
		}
		if (command.action !== "library") {
			await this.write();
			if (!this.written) {
				if (command.action === "preferences" && data.settings === command.settings) {
					data.settings = previous;
					this.conversations = sessions;
				}
				throw new Error("Could not save browser data.");
			}
		}
		return {
			bookmarks: data.bookmarks,
			settings: data.settings,
			devices: data.devices,
			history: data.history.filter((h) => h.conversation === conversation).map(({ url, time }) => ({ url, time })),
		};
	}
	async workflows(command: Extract<Command, { action: "workflows" }>) {
		await this.load();
		const previous = this.data.workflows ?? [];
		if (!command.save && !command.remove) return previous;
		const name = command.save?.name ?? command.remove;
		const next = previous.filter((w) => w.name !== name);
		if (command.save) next.push(command.save);
		if (next.length > 30 || JSON.stringify(next).length > 1000000)
			throw new Error("Workflow library full. Remove a test first.");
		this.data.workflows = next;
		await this.write();
		if (!this.written) {
			if (this.data.workflows === next) this.data.workflows = previous;
			throw new Error("Could not save workflows.");
		}
		return next;
	}
	private conversations = new Map<string, SavedTab[]>();
	private loaded = false;
	private reading?: Promise<void>;
	private writing = Promise.resolve();
	private written = "[]";
	private file: string;

	constructor(file: string) {
		this.file = file;
	}

	/** Reads the file, once. One that is missing or damaged holds no tabs: a browser that opens empty beats none. */
	load() {
		this.reading ??= readFile(this.file, "utf8")
			.then((text) => {
				const saved: unknown = JSON.parse(text);
				let rows: Static<typeof Saved>;
				if (Array.isArray(saved) && checkValue(Saved, saved) === undefined) rows = saved;
				else if (checkValue(Store, saved) === undefined) {
					const { tabs, ...data } = saved as Static<typeof Store>;
					this.data = data;
					rows = data.settings.restore ? tabs : [];
				} else return;
				this.written = text;
				for (const { conversation, tabs } of rows) this.conversations.set(conversation, restorable(tabs));
			})
			.catch(() => {})
			.finally(() => {
				this.loaded = true;
			});
		return this.reading;
	}

	get(conversation: string): SavedTab[] {
		return this.conversations.get(conversation) ?? [];
	}

	set(conversation: string, tabs: SavedTab[]) {
		if (!this.settings.restore) return;
		this.conversations.delete(conversation);
		const cleaned = restorable(tabs);
		if (cleaned.length) this.conversations.set(conversation, cleaned);
		for (const oldest of this.conversations.keys()) {
			if (this.conversations.size <= KEPT) break;
			this.conversations.delete(oldest);
		}
	}

	/** Failing to write only costs the tabs after a restart, so it never fails a browser action. */
	write() {
		if (!this.loaded) return this.writing;
		const text = JSON.stringify({
			...this.data,
			tabs: [...this.conversations].map(([conversation, tabs]) => ({ conversation, tabs })),
		});
		if (text !== this.written) {
			this.written = text;
			this.writing = this.writing
				.then(async () => {
					await mkdir(dirname(this.file), { recursive: true });
					// Renamed into place, so that a crash leaves the old file or the new one.
					await writeFile(`${this.file}.new`, text, { mode: 0o600 });
					await rename(`${this.file}.new`, this.file);
				})
				.catch(() => {
					this.written = "";
				});
		}
		return this.writing;
	}
}
