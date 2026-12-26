import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import type { BrowserContext, CDPSession, chromium, Page } from "playwright";
import { AgentFeedback } from "./agent-feedback.ts";
import { diagnostics, pageAction } from "./browser-page.ts";
import type { BrowserState, Command, Point, Reply, Scope, Viewport } from "./protocol.ts";
import { responsiveShots } from "./responsive-shots.ts";
import { isWebPage, type SavedTab, SavedTabs } from "./saved-tabs.ts";
import { StylePreview } from "./style-preview.ts";

// Before a pane connects, agent-only tabs still need a deterministic viewport.
const viewport = { width: 1280, height: 800 };
const idleTimeout = 30 * 60 * 1000;
let revision = 0;

// Resolve icons in Chromium, never by sending a site's URL to the viewer or a favicon service.
async function pageIcon() {
	const link = document.querySelector<HTMLLinkElement>('link[rel~="icon" i]');
	if (!link || !link.href || (!link.href.startsWith("data:image/") && new URL(link.href).origin !== location.origin))
		return;
	const image = new Image();
	image.crossOrigin = "anonymous";
	image.src = link.href;
	await image.decode();
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 16;
	canvas.getContext("2d")?.drawImage(image, 0, 0, 16, 16);
	return canvas.toDataURL();
}

class Tab {
	readonly id: string;
	pinned: boolean;
	readonly editor = new StylePreview();
	readonly feedback = new AgentFeedback();
	readonly page: Page;
	readonly logs: ReturnType<typeof diagnostics>;
	session?: Promise<CDPSession>;
	timer?: NodeJS.Timeout;
	frame?: string;
	revision = 0;
	fitPane = true;
	measuredSize?: Viewport;
	scroll?: Point;
	title: string;
	private nextTitle = 0;
	private icon?: string;
	/** The last web page opened here, also one that could not be loaded. */
	url: string;
	/** A reopened tab loads once it is looked at or used, so that many tabs don't all load at once. */
	private unloaded: boolean;
	private loading?: Promise<void>;
	/** Until its page takes over, a reopened tab can't be watched: Chromium is replacing what would be. */
	arriving = false;

	constructor(page: Page, paused: () => boolean, changed: () => void, saved?: SavedTab) {
		this.page = page;
		this.pinned = saved?.pinned ?? false;
		this.id = saved?.id ?? randomUUID();
		this.title = saved?.title ?? "";
		this.url = saved?.url ?? "";
		this.unloaded = !!saved;
		this.logs = diagnostics(page, paused);
		let failed = "";
		page.on("requestfailed", (request) => {
			if (request.isNavigationRequest() && request.frame() === page.mainFrame()) failed = request.url();
		});
		page.on("framenavigated", (frame) => {
			if (frame !== page.mainFrame()) return;
			void this.editor.release();
			this.feedback.clearTarget();
			this.arriving = false;
			this.nextTitle = 0;

			const url = frame.url();
			if (isWebPage(url)) this.url = url;
			// Chromium's error page: the address that failed is worth keeping, as its server may only be stopped.
			else if (this.failed) this.url = failed || this.url;
			else if (!this.unloaded) this.url = "";
			if (!this.unloaded) this.title = "";
			changed();
		});
		page.on("domcontentloaded", () => {
			this.icon = undefined;
			void this.readTitle().then(changed);
			const at = page.url();
			if (isWebPage(at))
				void page
					.evaluate(pageIcon)
					.then((icon) => {
						if (
							page.url() === at &&
							typeof icon === "string" &&
							/^data:image\/png;base64,[a-zA-Z0-9+/=]{1,2048}$/.test(icon)
						)
							this.icon = icon;
					})
					.catch(() => {});
		});
	}

	get failed() {
		return this.page.url().startsWith("chrome-error:");
	}

	private async readTitle() {
		if (!this.unloaded) this.title = await this.page.title().catch(() => "");
	}

	async describe(watch: boolean) {
		// A frame poll shouldn't ask every renderer for its title on every frame.
		if (!watch || Date.now() >= this.nextTitle) {
			this.nextTitle = Date.now() + 1000;
			await this.readTitle();
		}
		const url = this.unloaded ? this.url : this.page.url();
		return {
			id: this.id,
			pinned: this.pinned || undefined,
			title: this.title,
			url,
			icon: watch ? this.icon : undefined,
			failed: this.failed ? this.url : undefined,
		};
	}

	save(active: boolean): SavedTab {
		const viewport = this.fitPane ? undefined : (this.measuredSize ?? this.page.viewportSize() ?? undefined);
		return {
			id: this.id,
			pinned: this.pinned || undefined,
			url: this.url,
			title: this.title.slice(0, 300),
			active: active || undefined,
			viewport,
		};
	}

	/** Loads a reopened tab's page. One that fails shows Chromium's error page, as it would after a reload. */
	load() {
		if (this.unloaded) {
			this.unloaded = false;
			this.arriving = true;
			const done = () => {
				this.arriving = false;
			};
			this.loading = this.page.goto(this.url, { waitUntil: "domcontentloaded" }).then(done, done);
		}
		return this.loading;
	}

	/** Another page is about to take the place of a reopened one: don't load that first. */
	skip() {
		this.unloaded = false;
	}

	async resize({ width, height }: Viewport) {
		if (![width, height].every((size) => Number.isInteger(size) && size >= 100 && size <= 4096))
			throw new Error("Viewport dimensions must be integers between 100 and 4096");
		const current = this.page.viewportSize();
		if (current?.width === width && current.height === height) return;
		this.feedback.clearTarget();
		// The previous JPEG and scroll offset belong to the old coordinate space.
		this.frame = undefined;
		this.scroll = undefined;
		this.revision = ++revision;
		await this.page.setViewportSize({ width, height });
		const session = await this.session;
		await session?.send("Emulation.setVisibleSize", { width, height });
	}

	// Only encode frames for panes that are actively watching. CDP can keep
	// pushing a full stream even for a hidden, animated tab.
	async watch() {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.stop(), 3000).unref();
		if (this.arriving) return;
		this.session ??= this.start().catch((error) => {
			// Not kept: the next poll tries again.
			this.session = undefined;
			throw error;
		});
		await this.session;
	}

	private async start() {
		const session = await this.page.context().newCDPSession(this.page);
		// Chromium can clamp the backing window to 500 px while the page itself
		// reports 390 px. Match the screencast surface to the input coordinate space.
		await session.send("Emulation.setVisibleSize", this.page.viewportSize() ?? viewport);
		session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
			void session.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
			const size = this.page.viewportSize();
			// The native window can finish resizing after setVisibleSize and restore
			// Chromium's minimum width. Correct the surface before showing that frame.
			if (size && (metadata.deviceWidth !== size.width || metadata.deviceHeight !== size.height)) {
				void session.send("Emulation.setVisibleSize", size).catch(() => {});
				return;
			}
			this.frame = data;
			if (this.scroll && (this.scroll.x !== metadata.scrollOffsetX || this.scroll.y !== metadata.scrollOffsetY))
				this.feedback.clearTarget();
			this.scroll = { x: metadata.scrollOffsetX, y: metadata.scrollOffsetY };
			this.revision = ++revision;
		});
		await session.send("Page.startScreencast", { format: "jpeg", quality: 80 });
		return session;
	}

	stop() {
		clearTimeout(this.timer);
		void this.session?.then((session) => session.detach()).catch(() => {});
		this.session = undefined;
		this.frame = undefined;
		this.scroll = undefined;
		this.revision = 0;
	}
}

type Group = {
	conversation: string;
	tabs: Tab[];
	active?: Tab;
	opening?: Promise<boolean>;
	opened?: boolean;
	agents: number;
};

/** Waits for `work`, or rejects as soon as a person takes over. */
async function unlessAborted(work: Promise<void> | undefined, signal?: AbortSignal) {
	if (!work || !signal) return work;
	signal.throwIfAborted();
	const { promise, reject } = Promise.withResolvers<never>();
	const abort = () => reject(signal.reason);
	signal.addEventListener("abort", abort);
	try {
		await Promise.race([work, promise]);
	} finally {
		signal.removeEventListener("abort", abort);
	}
}

// A persistent Chromium profile can only be opened once. Conversations have
// independent tab groups, but share authentication and the human takeover gate.
class Project {
	private measuring?: Promise<unknown>;
	private groups = new Map<string, Group>();
	private context?: Promise<BrowserContext>;
	private blank?: Page;
	private timer?: NodeJS.Timeout;
	private closing?: Promise<void>;
	private expired = false;
	private access = new AbortController();
	private launch: () => Promise<BrowserContext>;
	private idleMs: number;
	private saved: SavedTabs;
	private saving?: NodeJS.Timeout;

	constructor(launch: () => Promise<BrowserContext>, idleMs: number, saved: SavedTabs) {
		this.launch = launch;
		this.saved = saved;
		this.idleMs = idleMs;
	}

	private touch() {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			void this.close();
		}, this.idleMs).unref();
	}

	async close() {
		if (this.closing) return this.closing;
		clearTimeout(this.timer);
		const saved = this.save();
		const context = this.context;
		this.forget();
		if (context) {
			this.closing = context.then((value) => value.close());
			try {
				await this.closing;
			} finally {
				this.closing = undefined;
			}
		}
		await saved;
	}

	private forget() {
		clearTimeout(this.saving);
		this.saving = undefined;
		this.expired = true;
		this.blank = undefined;
		this.groups.clear();
		this.context = undefined;
	}

	private save() {
		clearTimeout(this.saving);
		this.saving = undefined;
		for (const [conversation, { opened, tabs, active }] of this.groups)
			if (opened)
				this.saved.set(
					conversation,
					tabs.filter((tab) => tab.url).map((tab) => tab.save(tab === active)),
				);
		return this.saved.write();
	}

	// Saved a moment later: when Chromium dies its tabs close first, and those must not count as closed by anyone.
	private readonly changed = () => {
		this.saving ??= setTimeout(() => void this.save(), 500).unref();
	};

	private track(group: Group, page: Page, saved?: SavedTab) {
		const tab = new Tab(page, () => this.access.signal.aborted, this.changed, saved);
		void group.active?.editor.release();
		group.active?.feedback.clear();
		group.tabs.push(tab);
		page.on("framenavigated", (frame) => {
			if (frame === page.mainFrame()) this.saved.visit(group.conversation, frame.url());
		});
		group.active = tab;
		this.changed();
		page.on("popup", (popup) => this.track(group, popup));
		page.on("close", () => {
			tab.stop();
			group.tabs.splice(group.tabs.indexOf(tab), 1);
			if (group.active === tab) group.active = group.tabs.at(-1);
			this.changed();
		});
	}

	/** Opens a conversation's tabs as they were, or an empty one. Whether it reopened any. */
	private async open(group: Group, conversation: string) {
		await this.saved.load();
		const saved = this.saved.get(conversation);
		if (!saved.length) await this.create(group);
		for (const tab of saved) {
			await this.create(group, tab);
			if (tab.viewport) {
				await group.active?.resize(tab.viewport);
				if (group.active) group.active.fitPane = false;
			}
		}
		const index = saved.findIndex((tab) => tab.active);
		group.active = group.tabs[index] ?? group.active;
		group.opened = true;
		return saved.length > 0;
	}

	private start() {
		const starting = this.launch().then(
			(context) => {
				context.setDefaultTimeout(10_000);
				context.setDefaultNavigationTimeout(30_000);
				this.blank = context.pages()[0];
				// Chromium died, or something else closed it. The next action starts it again with the tabs saved last.
				context.on("close", () => {
					if (this.context !== starting) return;
					clearTimeout(this.timer);
					this.forget();
				});
				return context;
			},
			(error) => {
				this.context = undefined;
				throw error;
			},
		);
		return starting;
	}

	private async create(group: Group, saved?: SavedTab) {
		this.context ??= this.start();
		const context = await this.context;
		const blank = this.blank;
		this.blank = undefined;
		this.track(group, blank ?? (await context.newPage()), saved);
		const size = this.saved.settings.viewport;
		if (!saved && size && group.active) {
			const created = group.active;
			created.fitPane = false;
			await created.resize(size);
		}
	}

	private async state(group: Group, since?: number, watch = false): Promise<BrowserState> {
		const active = group.active;
		if (watch) await active?.watch();
		const tabs = await Promise.all(group.tabs.map((tab) => tab.describe(watch)));
		return {
			tabs,
			active: active?.id ?? "",
			settings: watch ? this.saved.settings : undefined,
			devices: watch ? this.saved.devices : undefined,

			activity: watch && !this.access.signal.aborted ? active?.feedback.current() : undefined,
			fitPane: active?.fitPane ?? true,
			viewport: active?.page.viewportSize() ?? viewport,
			control: this.access.signal.aborted ? "human" : group.agents ? "agent" : "idle",
			revision: active?.revision ?? 0,
			scroll: active?.scroll,
			frame: watch && active?.revision !== since ? active?.frame : undefined,
		};
	}

	async run(scope: Scope, command: Command): Promise<Reply> {
		const { agent, conversation } = scope;
		const { action } = command;
		if (this.measuring) await this.measuring.catch(() => {});
		if (action === "networkDetail") {
			if (agent) throw new Error("This action is reserved for the browser owner");
			const tab = this.groups.get(conversation)?.active;
			if (!tab || tab.id !== command.tab) throw new Error("Select the request again.");
			return { detail: await tab.logs.detail(command.id) };
		}
		if (action === "previewCSS" || action === "resetCSS") {
			if (agent) throw new Error("This action is reserved for the browser owner");
			const tab = this.groups.get(conversation)?.tabs.find((t) => t.id === command.tab);
			if (action === "resetCSS") {
				await tab?.editor.reset(command.selection);
				return {};
			}
			if (!tab || tab !== this.groups.get(conversation)?.active || !this.access.signal.aborted)
				throw new Error("Select the element again.");
			this.touch();
			return { preview: await tab.editor.apply(command.selection, command.patch) };
		}
		if (["library", "bookmark", "forget", "preferences", "device"].includes(action)) {
			if (agent) throw new Error("This action is reserved for the browser owner");
			if (this.closing) await this.closing;
			return { library: await this.saved.library(conversation, command) };
		}
		if (
			agent &&
			[
				"state",
				"takeover",
				"resume",
				"install",
				"servers",
				"fit",
				"moveTab",
				"pin",
				"capture",
				"responsive",
				"elementHTML",
				"clearLogs",
			].includes(action)
		)
			throw new Error("This action is reserved for the browser owner");
		if (this.closing) await this.closing;
		const signal = agent ? this.access.signal : undefined;
		signal?.throwIfAborted();
		const poll = !agent && (action === "state" || action === "diagnostics" || action === "clearLogs");
		if (!poll) this.touch();
		if (action === "resume") {
			if (this.access.signal.aborted) {
				const tabs = [...this.groups.values()].flatMap((group) => group.tabs);
				await Promise.all(
					tabs.map(async (tab) => {
						await tab.editor.release();
						await tab.page.evaluate(() => performance.clearResourceTimings()).catch(() => {});
					}),
				);
				for (const group of this.groups.values()) {
					for (const tab of group.tabs) {
						tab.stop();
						tab.logs.clearPrivate();
					}
				}
				this.access = new AbortController();
			}
			return {};
		}
		if (!agent && !poll && action !== "tabs" && !this.access.signal.aborted) {
			for (const group of this.groups.values()) for (const tab of group.tabs) tab.feedback.clear();
			this.access.abort(new Error("Browser under human control. Wait for the owner to resume."));
		}
		if (action === "takeover") return {};
		const group: Group = this.groups.get(conversation) ?? { conversation, tabs: [], agents: 0 };
		if (this.expired && poll) {
			if (command.action !== "state") return { result: [] };
			return {
				state: { ...(await this.state(group, undefined, true)), closed: this.saved.get(conversation).length },
			};
		}
		this.expired = false;
		if (agent) group.agents++;
		try {
			const first = !this.groups.has(conversation);
			if (first) {
				this.touch();
				this.groups.set(conversation, group);
				group.opening = this.open(group, conversation).catch((error) => {
					this.groups.delete(conversation);
					throw error;
				});
			}
			const reopened = await group.opening;
			signal?.throwIfAborted();
			if ((!first || reopened) && (action === "new" || (action === "navigate" && !group.active)))
				await this.create(group);
			signal?.throwIfAborted();
			return await this.act(group, command, scope.folder, signal);
		} finally {
			if (agent) group.agents--;
			// Never deliver an answer (including an error containing page content)
			// from an operation that was still in flight when the user took over.
			signal?.throwIfAborted();
		}
	}

	private async act(group: Group, command: Command, folder: string, signal?: AbortSignal): Promise<Reply> {
		if (command.action === "state") {
			if (group.active?.fitPane && command.pane) await group.active.resize(command.pane);
			void group.active?.load();
			return { state: await this.state(group, command.since, true) };
		}
		if (command.action === "tabs") return { result: await this.state(group) };
		if (command.action === "pin") {
			const tab = group.tabs.find((t) => t.id === command.tab);
			if (!tab) throw new Error("Tab not found in this conversation");
			group.tabs.splice(group.tabs.indexOf(tab), 1);
			tab.pinned = command.pinned;
			group.tabs.splice(group.tabs.filter((t) => t.pinned).length, 0, tab);
			this.changed();
			return {};
		}
		if (command.action === "moveTab") {
			const from = group.tabs.findIndex((t) => t.id === command.tab);
			const to = group.tabs.findIndex((t) => t.id === command.target);
			if (from < 0 || to < 0) throw new Error("Tab not found in this conversation");
			if (group.tabs[from].pinned !== group.tabs[to].pinned) return {};
			group.tabs.splice(to, 0, ...group.tabs.splice(from, 1));
			this.changed();
			return {};
		}
		if (command.action === "switch" || command.action === "close") {
			const tab = group.tabs.find((tab) => tab.id === command.tab);
			if (!tab) throw new Error("Tab not found in this conversation");
			if (command.action === "close") await tab.page.close();
			else {
				await group.active?.editor.release();
				group.active?.feedback.clear();
				group.active = tab;
			}
			this.changed();
			return { result: await this.state(group) };
		}
		const tab = group.active;
		if (!tab) throw new Error("Open a new browser tab first");
		if (
			(command.action === "capture" || command.action === "elementHTML" || command.action === "clearLogs") &&
			command.tab !== tab.id
		)
			throw new Error("The selected tab changed. Try again.");
		if (command.action === "clearLogs") {
			tab.logs.clear(command.panel);
			return {};
		}
		if (command.action === "diagnostics")
			return {
				result: tab.logs.read(command.panel),
				requestIds: !signal && command.panel === "network" ? tab.logs.ids() : undefined,
			};
		if (command.action === "responsive") {
			if (tab.id !== command.tab || this.measuring) throw new Error("Select the page again.");
			const work = (async () => {
				await tab.load();
				tab.stop();
				tab.measuredSize = tab.page.viewportSize() ?? undefined;
				return responsiveShots(tab.page, command.sizes);
			})();
			this.measuring = work;
			try {
				return { shots: await work };
			} finally {
				tab.measuredSize = undefined;
				this.measuring = undefined;
			}
		}
		if (command.action === "fit") {
			tab.fitPane = true;
			this.changed();
			return {};
		}
		if (command.action === "resize") {
			await tab.resize(command);
			tab.fitPane = false;
			this.changed();
			return { result: tab.page.viewportSize() };
		}
		if (command.action === "navigate") tab.skip();
		else await unlessAborted(tab.load(), signal);
		if (!signal && command.action === "inspect") {
			await tab.editor.release();
			const reply = await pageAction(tab.page, command, folder);
			if (reply.inspection)
				reply.inspection.selection = await tab.editor.select(tab.page, command, reply.inspection.selector);
			return reply;
		}
		const execute = () => pageAction(tab.page, command, folder, signal);
		return signal ? tab.feedback.perform(tab.page, command, execute) : execute();
	}
}

export class BrowserEngine {
	private projects = new Map<string, Project>();
	private root: string;
	private chromium: typeof chromium;
	private idleMs: number;
	constructor(root: string, browser: typeof chromium, idleMs = idleTimeout) {
		this.root = root;
		this.chromium = browser;
		this.idleMs = idleMs;
	}
	async run(scope: Scope, command: Command): Promise<Reply> {
		let project = this.projects.get(scope.project);
		if (!project) {
			const profile = join(this.root, createHash("sha256").update(scope.project).digest("hex"));
			project = new Project(
				() =>
					this.chromium.launchPersistentContext(profile, {
						channel: "chromium",
						chromiumSandbox: true,
						viewport,
						headless: true,
					}),
				this.idleMs,
				new SavedTabs(`${profile}.tabs.json`),
			);
			this.projects.set(scope.project, project);
		}
		return project.run(scope, command);
	}
	async close() {
		await Promise.all([...this.projects.values()].map((project) => project.close()));
		this.projects.clear();
	}
}
