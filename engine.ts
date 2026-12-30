import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import type { BrowserContext, chromium, Page } from "playwright";
import { auditPage } from "./audit-page.ts";
import { pageAction } from "./browser-page.ts";
import { scanPage } from "./debug-scan.ts";
import { profilePage } from "./performance-profile.ts";
import {
	type AgentEntry,
	type BrowserEngineName,
	type BrowserState,
	type Command,
	parameters,
	type Reply,
	type Scope,
	type TabCheck,
} from "./protocol.ts";
import { recorderStep } from "./recorder.ts";
import { responsiveShots, verifyPage } from "./responsive-shots.ts";
import { type SavedTab, SavedTabs } from "./saved-tabs.ts";
import { siteStorage } from "./site-storage.ts";
import { SleepingTab, Tab, viewport } from "./tab.ts";
import { testStep, validateWorkflow } from "./workflow-runner.ts";

const idleTimeout = 30 * 60 * 1000;
type Group = {
	tabCache?: { version: string; tabs: BrowserState["tabs"] };
	conversation: string;
	tabs: (Tab | SleepingTab)[];
	busy: number;
	active?: Tab;
	opening?: Promise<boolean>;
	opened?: boolean;
	agents: number;
};

// Compare the small fields directly. Serializing every favicon for every frame is expensive.
function sameTabs(previous: BrowserState["tabs"], next: BrowserState["tabs"]) {
	return (
		previous.length === next.length &&
		next.every((t, i) => {
			const old = previous[i];
			return (
				t.id === old.id &&
				t.title === old.title &&
				t.url === old.url &&
				t.failed === old.failed &&
				t.pinned === old.pinned &&
				t.group === old.group &&
				t.sleeping === old.sleeping &&
				t.icon === old.icon
			);
		})
	);
}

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
	private controlVersion = 0;
	private access = new AbortController();
	private readOnly = false;
	private activityId = 0;
	private logs = new Map<string, AgentEntry[]>();
	private launch: (engine: BrowserEngineName, manual: boolean) => Promise<BrowserContext>;
	private idleMs: number;
	private saved: SavedTabs;
	private saving?: NodeJS.Timeout;
	private sweep?: NodeJS.Timeout;
	private sweeping = false;

	async sleepIdleTabs(now: number) {
		if (this.sweeping || this.transition || this.manual) return;
		this.sweeping = true;
		try {
			for (const group of this.groups.values()) {
				if (!group.opened || group.busy) continue;
				for (const tab of [...group.tabs]) {
					if (!(tab instanceof Tab) || tab === group.active || now - tab.inactiveSince < 300_000) continue;
					const since = tab.inactiveSince;
					const snapshot = await tab.snapshotForSleep().catch(() => undefined);
					const index = group.tabs.indexOf(tab);
					if (
						!snapshot ||
						index < 0 ||
						group.busy ||
						group.active === tab ||
						tab.pinned ||
						since !== tab.inactiveSince ||
						this.groups.get(group.conversation) !== group
					)
						continue;
					group.tabs[index] = snapshot;
					tab.stop();
					await tab.page.close().catch(() => {
						const at = group.tabs.indexOf(snapshot);
						if (at >= 0 && !tab.page.isClosed() && !snapshot.waking) group.tabs[at] = tab;
					});
				}
			}
		} finally {
			this.sweeping = false;
		}
	}

	constructor(launch: Project["launch"], idleMs: number, saved: SavedTabs) {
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
		const context = this.context;
		const groups = [...this.groups.values()];
		// Capture live offsets before shutdown, even if no pane has started
		// streaming. Read only active pages, in parallel with a bounded wait.
		const positions = Promise.all(
			groups.map(({ active }) =>
				this.saved.settings.restore && active && !active.testView && !active.measuredSize
					? active.liveScroll()
					: undefined,
			),
		);
		this.forget();
		this.closing = positions.then(async (offsets) => {
			for (const [i, group] of groups.entries()) this.snapshot(group, offsets[i]);
			await Promise.all([this.saved.write(), context?.then((value) => value.close())]);
		});
		try {
			await this.closing;
		} finally {
			this.closing = undefined;
		}
	}

	private forget() {
		clearInterval(this.sweep);
		this.sweep = undefined;
		clearTimeout(this.saving);
		this.saving = undefined;
		this.expired = true;
		this.blank = undefined;
		this.groups.clear();
		this.logs.clear();
		this.context = undefined;
	}

	private snapshot({ opened, conversation, tabs, active }: Group, scroll?: SavedTab["scroll"]) {
		if (!opened) return;
		this.saved.set(
			conversation,
			tabs
				.filter((tab) => tab.url)
				.map((tab) => {
					const saved = tab.save(tab === active);
					if (scroll && tab === active) saved.scroll = scroll;
					return saved;
				}),
		);
	}

	private save() {
		clearTimeout(this.saving);
		this.saving = undefined;
		for (const group of this.groups.values()) this.snapshot(group);
		return this.saved.write();
	}

	// Saved a moment later: when Chromium dies its tabs close first, and those must not count as closed by anyone.
	private readonly changed = () => {
		this.saving ??= setTimeout(() => void this.save(), 500).unref();
	};

	private track(group: Group, page: Page, saved?: SavedTab, replacing?: SleepingTab) {
		const tab = new Tab(page, () => this.access.signal.aborted, this.changed, saved);
		if (replacing) {
			tab.restoreScroll = replacing.position;
			tab.fitPane = !saved?.viewport;
			group.tabs[group.tabs.indexOf(replacing)] = tab;
		} else {
			if (group.active) group.active.inactiveSince = Date.now();
			void group.active?.editor.release();
			group.active?.feedback.clear();
			group.active?.stop();
			group.tabs.push(tab);
			group.active = tab;
		}
		page.on("framenavigated", (frame) => {
			if (frame === page.mainFrame()) this.saved.visit(group.conversation, frame.url());
		});
		this.changed();
		page.on("popup", (popup) => this.track(group, popup));
		page.on("close", () => {
			tab.stop();
			const index = group.tabs.indexOf(tab);
			if (index < 0) return;
			group.tabs.splice(index, 1);
			if (group.active === tab) {
				const last = group.tabs.at(-1);
				group.active = last instanceof Tab ? last : undefined;
			}
			this.changed();
		});
		return tab;
	}

	private wake(group: Group, entry: Tab | SleepingTab): Promise<Tab> {
		if (entry instanceof Tab) return Promise.resolve(entry);
		entry.waking ??= (async () => {
			const context = await this.context;
			if (!context) throw new Error("Browser closed");
			const page = await context.newPage();
			try {
				const saved = entry.save(false);
				if (saved.viewport) await page.setViewportSize(saved.viewport);
				if (!group.tabs.includes(entry) || this.groups.get(group.conversation) !== group)
					throw new Error("Tab closed");
				return this.track(group, page, saved, entry);
			} catch (error) {
				await page.close().catch(() => {});
				throw error;
			}
		})().finally(() => {
			entry.waking = undefined;
		});
		return entry.waking;
	}

	/** Opens a conversation's tabs as they were, or an empty one. Whether it reopened any. */
	private async open(group: Group, conversation: string) {
		await this.saved.load();
		const saved = this.saved.get(conversation);
		if (!saved.length) await this.create(group);
		// A blank Chromium page still owns a renderer. Allocate one only for the selected tab.
		const selected = saved.find((tab) => tab.active) ?? saved.at(-1);
		for (const tab of saved) {
			if (tab !== selected) {
				group.tabs.push(new SleepingTab(tab));
				continue;
			}
			await this.create(group, tab);
			if (tab.viewport && group.active) {
				await group.active.resize(tab.viewport);
				group.active.fitPane = false;
			}
		}
		group.opened = true;
		return saved.length > 0;
	}

	private start() {
		const starting = this.launch(this.saved.settings.engine ?? "chromium", false).then(
			async (context) => {
				// Controlled fields can update defaultValue on every edit. Remember only the edit, never its contents.
				try {
					await context.addInitScript(() => {
						const edited = () => Reflect.set(document, Symbol.for("quangthai.browser.edited"), true);
						for (const event of ["input", "change"])
							window.addEventListener(event, edited, { capture: true, once: true });
					});
				} catch (error) {
					await context.close().catch(() => {});
					this.context = undefined;
					throw error;
				}
				context.setDefaultTimeout(10_000);
				context.setDefaultNavigationTimeout(30_000);
				this.blank = context.pages()[0];
				this.sweep ??= setInterval(() => void this.sleepIdleTabs(Date.now()), 30_000).unref();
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
				if (this.saved.settings.engine === "chrome")
					throw new Error("Google Chrome is unavailable on the Pi host.");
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

	private async state(group: Group, since?: number, watch = false, knownTabs?: string): Promise<BrowserState> {
		if (watch) await group.active?.watch();
		await Promise.all(group.tabs.map((tab) => (tab instanceof Tab ? tab.refreshTitle(watch) : undefined)));
		// A switch or close may finish during the asynchronous reads. Sample the
		// active tab, tab order and frame together after all of them finish.
		const active = group.active;
		const tabs: BrowserState["tabs"] = group.tabs.map((tab) => tab.describe(watch));
		if (watch && (!group.tabCache || !sameTabs(group.tabCache.tabs, tabs)))
			group.tabCache = { version: randomUUID(), tabs };
		const tabsVersion = watch ? group.tabCache?.version : undefined;
		const reuseTabs = !!knownTabs && tabsVersion === knownTabs;
		return {
			tabs: reuseTabs ? [] : tabs,
			tabsVersion,
			reuseTabs: reuseTabs || undefined,
			active: active?.id ?? "",
			debugRevision: watch ? active?.debugRevision : undefined,
			agentReadOnly: watch ? this.readOnly : undefined,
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

	private manual?: BrowserContext;
	private transition?: Promise<void>;
	private requests = 0;
	private shuttingDown = false;

	async shutdown() {
		this.shuttingDown = true;
		await this.transition?.catch(() => {});
		await this.manual?.close();
		await this.close();
	}

	async run(scope: Scope, command: Command): Promise<Reply> {
		if (this.shuttingDown) throw new Error("Browser is closing.");
		if (this.transition && !scope.agent && command.action === "state") {
			await this.transition.catch(() => {});
			if (this.shuttingDown) throw new Error("Browser is closing.");
		}
		if (this.manual && !scope.agent && command.action === "state") {
			const state = await this.state(
				{ conversation: scope.conversation, tabs: [], agents: 0, busy: 0 },
				undefined,
				true,
			);
			return { state: { ...state, manualLogin: this.saved.settings.engine ?? "chromium" } };
		}
		if (this.manual || this.transition)
			throw new Error("Browser paused. Close the sign-in window before using the browser.");
		if (command.action === "manualLogin" || command.action === "switchEngine") {
			if (scope.agent) throw new Error("Only the browser owner can change engines or sign in.");
			if (this.requests || this.sweeping || this.closing)
				throw new Error("Browser is busy. Finish the current action and try again.");
			this.transition = this.handoff(scope.conversation, command.engine, command.action === "manualLogin");
			try {
				await this.transition;
				return {};
			} finally {
				this.transition = undefined;
			}
		}
		this.requests++;
		try {
			return await this.dispatch(scope, command);
		} finally {
			this.requests--;
		}
	}

	private async handoff(conversation: string, engine: BrowserEngineName, manual: boolean) {
		await this.saved.load();
		const current = this.saved.settings.engine ?? "chromium";
		if (manual && engine !== current) throw new Error("Browser changed. Reopen Settings.");
		if (!manual && engine === current) return;
		for (const group of this.groups.values()) {
			if (group.conversation !== conversation && group.tabs.length)
				throw new Error("Close browser tabs in other conversations in this project first.");
			if (!this.saved.settings.restore && group.tabs.some((t) => t.url))
				throw new Error("Enable Restore open tabs or close open pages first.");
			if (group.tabs.some((t) => t instanceof Tab && (t.measuredSize || t.testView || t.arriving)))
				throw new Error("Finish the current preview or navigation first.");
		}
		clearTimeout(this.timer);
		try {
			// Check the other binary and its own profile before closing the current one.
			if (!manual) {
				try {
					const probe = await this.launch(engine, false);
					await probe.close();
				} catch {
					throw new Error(
						"Cannot start the selected browser. Check its installation and profile availability on the Pi host.",
					);
				}
			}
			this.controlVersion++;
			this.access.abort(new Error("Browser under human control. Wait for the owner to resume."));
			for (const group of this.groups.values()) this.snapshot(group, await group.active?.liveScroll());
			// Require a durable snapshot before releasing the profile lock.
			await this.saved.library(conversation, {
				action: "preferences",
				settings: { ...this.saved.settings, engine },
			});
			await this.close();
			this.expired = false;
			if (manual) {
				try {
					const window = await this.launch(engine, true);
					this.manual = window;
					window.on("close", () => {
						if (this.manual === window) {
							this.manual = undefined;
							this.touch();
						}
					});
				} catch {
					throw new Error(
						"Could not open a sign-in window. Check that the Pi host has a desktop and the profile is available.",
					);
				}
			}
		} finally {
			if (!this.manual) this.touch();
		}
	}

	private async dispatch(scope: Scope, command: Command): Promise<Reply> {
		const { agent, conversation } = scope;
		const { action } = command;
		if (agent && !Object.hasOwn(parameters, action)) throw new Error("This action is reserved for the browser owner");
		if (action === "agentControl") {
			if (command.clear) this.logs.delete(conversation);
			if (command.readOnly !== undefined && command.readOnly !== this.readOnly) {
				this.readOnly = command.readOnly;
				if (this.readOnly && !this.access.signal.aborted) {
					this.access.abort(new Error("Browser switched to read-only mode."));
					this.access = new AbortController();
				}
			}
			return {
				agentReadOnly: this.readOnly,
				agentLog: this.logs.get(conversation)?.map((entry) => ({ ...entry })) ?? [],
			};
		}
		if (!agent && command.action === "audit") {
			const group = this.groups.get(conversation);
			const target = group?.active;
			if (!target || target.page.url() !== command.url || target.id !== command.tab || !/^https?:/.test(command.url))
				throw new Error("Select a loaded web page to audit.");
			const audit = await auditPage(target.page);
			if (this.groups.get(conversation)?.active !== target || target.page.url() !== command.url)
				throw new Error("Page changed during audit.");
			return { audit };
		}
		if (!agent && command.action === "checks") return this.checks(conversation, command.targets);
		if (!agent) return this.execute(scope, command);
		const signal = this.access.signal;
		signal.throwIfAborted();
		const start = performance.now();
		const entry: AgentEntry = {
			id: ++this.activityId,
			action: action === "read" && command.waitFor ? "wait + read" : action,
			status: "Running",
		};
		const rows = this.logs.get(conversation) ?? [];
		rows.unshift(entry);
		if (rows.length > 30) rows.pop();
		this.logs.set(conversation, rows);
		try {
			if (
				this.readOnly &&
				!["tabs", "read", "inspect", "screenshot", "diagnostics", "debug", "checks"].includes(action)
			) {
				entry.status = "Blocked";
				throw new Error(
					"Read-only browser mode. Only tabs, read, inspect, screenshot, diagnostics, debug and checks are available.",
				);
			}
			const reply =
				command.action === "checks"
					? await this.checks(conversation, command.targets)
					: await this.execute(scope, command);
			entry.status = "Done";
			return reply;
		} catch (error) {
			if (entry.status === "Running") entry.status = signal.aborted ? "Interrupted" : "Failed";
			throw error;
		} finally {
			entry.duration = Math.round(performance.now() - start);
		}
	}
	private async checks(conversation: string, targets: Extract<Command, { action: "checks" }>["targets"]) {
		if (!targets.length || targets.length > 8 || new Set(targets.map((t) => t.tab)).size !== targets.length)
			throw new Error("Choose 1 to 8 distinct tabs.");
		const signal = this.access.signal;
		signal.throwIfAborted();
		const group = this.groups.get(conversation);
		// Only inspect existing renderers. Never open a conversation or wake a sleeping tab.
		const result = await Promise.all(
			targets.map(async ({ tab, pageId }): Promise<TabCheck> => {
				const target = group?.tabs.find((t) => t.id === tab);
				if (!group || !target) return { tab, reason: "Tab unavailable" };
				if (!(target instanceof Tab)) return { tab, reason: "Sleeping" };
				if (!/^https?:/.test(target.page.url())) return { tab, reason: "Not a loaded web page" };
				try {
					const report = await scanPage(target, pageId);
					if (group.tabs.includes(target) && this.groups.get(conversation) === group) return { tab, report };
				} catch {
					// Do not expose page exceptions or addresses in reports.
				}
				return { tab, reason: "Page changed or unavailable" };
			}),
		);
		signal.throwIfAborted();
		return { result };
	}
	private async execute(scope: Scope, command: Command): Promise<Reply> {
		const { agent, conversation } = scope;
		const { action } = command;
		const signal = agent ? this.access.signal : undefined;
		signal?.throwIfAborted();
		// A newer owner gesture supersedes a pending resume, even during a responsive preview.
		const poll =
			!agent &&
			(action === "state" ||
				action === "diagnostics" ||
				action === "clearLogs" ||
				action === "profile" ||
				action === "debug");
		const library = ["library", "bookmark", "forget", "preferences", "device"].includes(action);
		const workspaceAction =
			action === "workspaces" ||
			action === "saveWorkspace" ||
			action === "renameWorkspace" ||
			action === "deleteWorkspace";
		const grouping = action === "editGroup" || action === "collapseGroup" || action === "ungroup";
		const gesture =
			!grouping &&
			!agent &&
			!poll &&
			!library &&
			!workspaceAction &&
			action !== "tabs" &&
			action !== "networkDetail" &&
			action !== "resetCSS" &&
			action !== "storage" &&
			action !== "recorder" &&
			action !== "workflows" &&
			action !== "testViewport" &&
			action !== "testStep";
		const version = gesture ? ++this.controlVersion : this.controlVersion;
		if (this.measuring) await this.measuring.catch(() => {});
		if (action === "testViewport") {
			const group = this.groups.get(conversation);
			const tab = group?.tabs.find((t) => t.id === command.tab);
			if (!command.device) {
				if (tab instanceof Tab && tab.testView?.id === command.id) await tab.restoreTestView();
				return {};
			}
			if (!(tab instanceof Tab) || group?.active !== tab || !this.access.signal.aborted)
				throw new Error("Take over the selected test tab first.");
			if (tab.testView && tab.testView.id !== command.id) throw new Error("A test run is already active.");
			const { width, height } = command.device;
			if (width * height > 4000000) throw new Error("Choose a viewport up to 4 megapixels.");
			this.touch();
			tab.testView = {
				id: command.id,
				original: tab.testView?.original ?? tab.page.viewportSize()!,
				size: { width, height },
			};
			await tab.resize({ width, height });
			return {};
		}
		if (action === "recorder" || action === "workflows" || action === "testStep") {
			const group = this.groups.get(conversation);
			const tab = group?.active;
			const access = this.access;
			if (!tab || !access.signal.aborted) throw new Error("Take over before using the recorder.");
			const check = () => {
				if (action === "testStep") {
					const size = tab.page.viewportSize();
					const test = tab.testView;
					if (
						command.runId !== test?.id ||
						(test && (test.size.width !== size?.width || test.size.height !== size?.height))
					)
						throw new Error("Test viewport changed.");
				}
				if (group?.active !== tab || tab.id !== command.tab || access !== this.access)
					throw new Error("Tab or control changed.");
			};
			check();
			if (action === "workflows") {
				if (command.save) validateWorkflow(command.save, new URL(tab.page.url()).origin);
				const workflows = await this.saved.workflows(command);
				check();
				return { workflows };
			}
			if (action === "testStep") {
				this.touch();
				if (command.checkOverflow) {
					const overflow = await tab.page.evaluate(() =>
						Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
					);
					check();
					if (!Number.isSafeInteger(overflow)) throw new Error("Layout measurement unavailable.");
					return { result: overflow };
				}
				return testStep(tab.page, command.start, command.step, check);
			}
			return recorderStep(tab.page, access, tab.id, command.input, command.replay, check, command.suggest);
		}
		if (action === "storage") {
			const group = this.groups.get(conversation);
			const tab = group?.active;
			const access = this.access;
			if (!tab || !access.signal.aborted) throw new Error("Take over the browser to manage site data.");
			const check = () => {
				if (
					this.access !== access ||
					group?.active !== tab ||
					tab.id !== command.tab ||
					tab.page.url() !== command.url ||
					!/^https?:/.test(command.url)
				)
					throw new Error("Select the current page again.");
			};
			check();
			const storage = await siteStorage(tab.page, command, check);
			check();
			return { storage };
		}
		if (action === "profile") {
			const group = this.groups.get(conversation);
			const tab = group?.active;
			if (!tab || tab.id !== command.tab || !/^https?:/.test(tab.page.url()))
				throw new Error("Select a loaded page first.");
			const url = tab.page.url();
			const access = this.access;
			const profile = await profilePage(tab.page, command.record);
			if (group?.active !== tab || tab.page.url() !== url || this.access !== access)
				throw new Error("Page changed. Measure again.");
			return { profile };
		}
		if (action === "networkDetail") {
			const tab = this.groups.get(conversation)?.active;
			if (!tab || tab.id !== command.tab) throw new Error("Select the request again.");
			return { detail: await tab.logs.detail(command.id) };
		}
		if (action === "previewCSS" || action === "resetCSS") {
			const tab = this.groups.get(conversation)?.tabs.find((t) => t.id === command.tab);
			if (action === "resetCSS") {
				if (tab instanceof Tab) await tab.editor.reset(command.selection);
				return {};
			}
			if (!tab || tab !== this.groups.get(conversation)?.active || !this.access.signal.aborted)
				throw new Error("Select the element again.");
			this.touch();
			return { preview: await tab.editor.apply(command.selection, command.patch) };
		}
		if (workspaceAction) {
			if (this.closing) await this.closing;
			if (action !== "saveWorkspace") return { workspaces: await this.saved.workspaces(command) };
			const group = this.groups.get(conversation);
			const selected = new Map(command.selected.map((item) => [item.id, item.url]));
			const chosen = group?.tabs.filter((t) => selected.has(t.id)) ?? [];
			if (!group || chosen.length !== command.selected.length)
				throw new Error("The selected tabs changed. Review them again.");
			const active = chosen.find((t) => t === group.active) ?? chosen[0];
			const position = active instanceof Tab ? await active.liveScroll() : undefined;
			if (this.groups.get(conversation) !== group || chosen.some((tab) => !group.tabs.includes(tab)))
				throw new Error("The selected tabs changed. Review them again.");
			const snapshot = chosen.map((t) => {
				const saved = t.save(t === active);
				if (saved.url !== selected.get(t.id)) throw new Error("A selected page changed. Review the tabs again.");
				return {
					url: saved.url,
					title: saved.title,
					active: saved.active,
					pinned: saved.pinned,
					group: saved.group,
					viewport: saved.viewport,
					scroll: t === active ? (position ?? saved.scroll) : saved.scroll,
				};
			});
			return { workspaces: await this.saved.workspaces(command, snapshot) };
		}
		if (library) {
			if (this.closing) await this.closing;
			if (command.action === "preferences") {
				await this.saved.load();
				// Engine changes must go through the exclusive profile handoff.
				return {
					library: await this.saved.library(conversation, {
						...command,
						settings: { ...command.settings, engine: this.saved.settings.engine },
					}),
				};
			}
			return { library: await this.saved.library(conversation, command) };
		}
		if (this.closing) await this.closing;
		signal?.throwIfAborted();
		if (!poll) this.touch();
		if (action === "resume") {
			if (this.access.signal.aborted && version === this.controlVersion) {
				const tabs = [...this.groups.values()].flatMap((group) => group.tabs).filter((tab) => tab instanceof Tab);
				await Promise.all(
					tabs.map(async (tab) => {
						await tab.restoreTestView();
						await tab.editor.release();
						await tab.page.evaluate(() => performance.clearResourceTimings()).catch(() => {});
					}),
				);
				if (version !== this.controlVersion) return {};
				for (const group of this.groups.values()) {
					for (const tab of group.tabs) {
						if (!(tab instanceof Tab)) continue;
						tab.stop();
						tab.logs.clearPrivate();
					}
				}
				this.access = new AbortController();
			}
			return {};
		}
		if (gesture && !this.access.signal.aborted) {
			for (const group of this.groups.values())
				for (const tab of group.tabs) if (tab instanceof Tab) tab.feedback.clear();
			this.access.abort(new Error("Browser under human control. Wait for the owner to resume."));
		}
		if (action === "takeover") return {};
		const group: Group = this.groups.get(conversation) ?? { conversation, tabs: [], agents: 0, busy: 0 };
		if (this.expired && poll) {
			if (command.action !== "state") return { result: [] };
			return {
				state: { ...(await this.state(group, undefined, true)), closed: this.saved.get(conversation).length },
			};
		}
		this.expired = false;
		if (agent) group.agents++;
		if (!poll) group.busy++;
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
			const next = command.action === "openLink" ? this.linkCommand(group, command.url) : command;
			if ((!first || reopened) && (next.action === "new" || (next.action === "navigate" && !group.active)))
				await this.create(group);
			signal?.throwIfAborted();
			if (!group.active && group.tabs.length && next.action !== "switch" && next.action !== "close")
				await this.fallback(group);
			signal?.throwIfAborted();
			if (!poll) group.active?.interact();
			return await this.act(group, next, scope.folder, signal);
		} finally {
			if (agent) group.agents--;
			if (!poll) group.busy--;
			// Never deliver an answer (including an error containing page content)
			// from an operation that was still in flight when the user took over.
			signal?.throwIfAborted();
		}
	}

	// Resolve chat and terminal links against live tabs, not the pane's last poll.
	private linkCommand(group: Group, destination: string): Command {
		const url = new URL(destination).href;
		const current = group.active?.describe(false).url;
		const match = current === url ? group.active : group.tabs.find((tab) => tab.describe(false).url === url);
		if (match) return { action: "switch", tab: match.id };
		return { action: current === "about:blank" ? "navigate" : "new", url };
	}

	private async fallback(group: Group) {
		const last = group.tabs.at(-1);
		if (!group.active && last) {
			const tab = await this.wake(group, last);
			if (group.tabs.includes(tab)) group.active ??= tab;
		}
	}

	private async act(group: Group, command: Command, folder: string, signal?: AbortSignal): Promise<Reply> {
		if (command.action === "editGroup" || command.action === "collapseGroup" || command.action === "ungroup") {
			const members = group.tabs.filter((t) => command.id && t.group?.id === command.id);
			if (command.id && !members.length) throw new Error("This tab group no longer exists.");
			if (command.action === "editGroup") {
				const name = command.name.trim();
				if (!name) throw new Error("Enter a group name.");
				const selected = group.tabs.filter((t) => command.tabs.includes(t.id));
				if (!selected.length || selected.length !== command.tabs.length)
					throw new Error("The selected tabs changed. Review them again.");
				const next = {
					id: command.id ?? randomUUID(),
					name,
					color: command.color,
					collapsed: members[0]?.group?.collapsed ?? false,
				};
				for (const t of members) t.group = undefined;
				for (const t of selected) t.group = next;
			} else {
				for (const t of members)
					t.group = command.action === "ungroup" ? undefined : { ...t.group!, collapsed: command.collapsed };
			}
			this.changed();
			return {};
		}
		if (command.action === "restoreWorkspace") {
			const workspace = this.saved.workspace(command);
			const groups = new Map<string, string>();
			const additions = workspace.tabs.map(({ scroll, ...saved }) => {
				const url = new URL(saved.url);
				if (!/^https?:$/.test(url.protocol) || url.username || url.password)
					throw new Error("Unsupported workspace URL.");
				if (saved.group) {
					const id = groups.get(saved.group.id) ?? randomUUID();
					groups.set(saved.group.id, id);
					saved.group = { ...saved.group, id };
				}
				return new SleepingTab({ ...saved, id: randomUUID() }, scroll);
			});
			const current = additions[workspace.tabs.findIndex((t) => t.active)] ?? additions[0];
			if (!current) throw new Error("Workspace is empty.");
			const pinned = group.tabs.filter((t) => t.pinned).length;
			group.tabs.splice(pinned, 0, ...additions.filter((t) => t.pinned));
			group.tabs.push(...additions.filter((t) => !t.pinned));
			let selected: Tab;
			try {
				selected = await this.wake(group, current);
			} catch (error) {
				group.tabs = group.tabs.filter((t) => !additions.some((a) => a.id === t.id));
				throw error;
			}
			if (group.active) {
				group.active.inactiveSince = Date.now();
				void group.active.editor.release();
				group.active.feedback.clear();
				group.active.stop();
			}
			group.active = selected;
			this.changed();
			void selected.load();
			return {};
		}
		if (command.action === "state") {
			if (group.active?.fitPane && !group.active.testView && command.pane) await group.active.resize(command.pane);
			void group.active?.load();
			const request = command.reference;
			const other = request && group.tabs.find((t) => t.id === request.tab);
			// Watching a second surface never wakes a sleeping tab or changes the input target.
			if (other instanceof Tab && other !== group.active) {
				other.inactiveSince = Date.now();
				await other.watch().catch(() => {});
			}
			const state = await this.state(group, command.since, true, command.knownTabs);
			if (request && other instanceof Tab && group.tabs.includes(other) && other.id !== state.active)
				state.reference = {
					tab: other.id,
					revision: other.revision,
					frame: other.revision !== request.since ? other.frame : undefined,
				};
			return { state };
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
			if (command.action === "close") {
				if (tab instanceof SleepingTab) group.tabs.splice(group.tabs.indexOf(tab), 1);
				else await tab.page.close();
				await this.fallback(group);
			} else {
				const selected = await this.wake(group, tab);
				signal?.throwIfAborted();
				await group.active?.editor.release();
				group.active?.feedback.clear();
				signal?.throwIfAborted();
				if (!group.tabs.includes(selected)) throw new Error("Tab closed");
				if (group.active && group.active !== selected) {
					group.active.inactiveSince = Date.now();
					group.active.stop();
				}
				group.active = selected;
				selected.interact();
				if (tab instanceof SleepingTab) void selected.load();
			}
			this.changed();
			return { result: await this.state(group) };
		}
		const tab = group.active;
		if (!tab) throw new Error("Open a new browser tab first");
		if (command.action === "debug") {
			if (command.tab && command.tab !== tab.id) throw new Error("The active tab changed.");
			const access = this.access;
			if (access.signal.aborted) throw new Error("Resume browser control before debugging.");
			const result = await scanPage(tab, command.pageId);
			if (group.active !== tab || access !== this.access || access.signal.aborted)
				throw new Error("Tab or control changed during scan.");
			if (signal) tab.debugRevision++;
			return { result };
		}
		if (
			(command.action === "capture" ||
				command.action === "elementHTML" ||
				command.action === "clearLogs" ||
				(command.action === "diagnostics" && command.tab !== undefined)) &&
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
				...(!signal && command.panel === "network" ? tab.logs.summary() : {}),
			};
		if (command.action === "responsive" || command.action === "verify") {
			if (tab.id !== command.tab || this.measuring) throw new Error("Select the page again.");
			const work = (async (): Promise<Reply> => {
				await tab.load();
				tab.stop();
				tab.measuredSize = tab.page.viewportSize() ?? undefined;
				return command.action === "verify"
					? { verification: await verifyPage(tab.page, command.sizes, command.scroll) }
					: { shots: await responsiveShots(tab.page, command.sizes) };
			})();
			this.measuring = work;
			try {
				return await work;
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
		return signal ? tab.feedback.perform(tab.page, command, execute, signal) : execute();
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
				(engine, manual) =>
					this.chromium.launchPersistentContext(engine === "chrome" ? `${profile}.chrome` : profile, {
						channel: engine,
						chromiumSandbox: true,
						viewport: manual ? null : viewport,
						headless: !manual,
					}),
				this.idleMs,
				new SavedTabs(`${profile}.tabs.json`),
			);
			this.projects.set(scope.project, project);
		}
		return project.run(scope, command);
	}
	async sleepIdleTabs(now = Date.now()) {
		await Promise.all([...this.projects.values()].map((project) => project.sleepIdleTabs(now)));
	}
	async close() {
		await Promise.all([...this.projects.values()].map((project) => project.shutdown()));
		this.projects.clear();
	}
}
