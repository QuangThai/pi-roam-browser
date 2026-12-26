import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { arr, bool, checkValue, int, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";

const SavedTab = obj({
	id: str({ min: 1, max: 128 }),
	url: str({ max: 65536 }),
	title: str(),
	active: opt(bool()),
	/** The size it was fixed to. None: it follows the pane. */
	viewport: opt(obj({ width: int({ min: 100, max: 4096 }), height: int({ min: 100, max: 4096 }) })),
});
const Saved = arr(obj({ conversation: str(), tabs: arr(SavedTab) }));
export type SavedTab = Static<typeof SavedTab>;

/** Conversations are never reported as deleted, so only the ones used last are kept. */
const KEPT = 100;

export function isWebPage(url: string) {
	return /^https?:/.test(url);
}

/** The tabs each conversation of a project had open, in a file that outlives Chromium and Pi Roam. */
export class SavedTabs {
	private conversations = new Map<string, SavedTab[]>();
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
				if (checkValue(Saved, saved) !== undefined) return;
				this.written = text;
				for (const { conversation, tabs } of saved as Static<typeof Saved>)
					this.conversations.set(
						conversation,
						tabs.filter((tab) => isWebPage(tab.url)),
					);
			})
			.catch(() => {});
		return this.reading;
	}

	get(conversation: string): SavedTab[] {
		return this.conversations.get(conversation) ?? [];
	}

	set(conversation: string, tabs: SavedTab[]) {
		this.conversations.delete(conversation);
		if (tabs.length) this.conversations.set(conversation, tabs);
		for (const oldest of this.conversations.keys()) {
			if (this.conversations.size <= KEPT) break;
			this.conversations.delete(oldest);
		}
	}

	/** Failing to write only costs the tabs after a restart, so it never fails a browser action. */
	write() {
		const text = JSON.stringify([...this.conversations].map(([conversation, tabs]) => ({ conversation, tabs })));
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
