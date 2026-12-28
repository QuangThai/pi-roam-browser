import { randomUUID } from "node:crypto";
import type { CDPSession, Page } from "playwright";
import { AgentFeedback } from "./agent-feedback.ts";
import { forgetTargets } from "./agent-targets.ts";
import { diagnostics } from "./browser-page.ts";
import type { Point, TabGroup, Viewport } from "./protocol.ts";
import { isWebPage, type SavedTab } from "./saved-tabs.ts";
import { StylePreview } from "./style-preview.ts";

// Before a pane connects, agent-only tabs still need a deterministic viewport.
export const viewport = { width: 1280, height: 800 };
let revision = 0;

// During a resize a scaled JPEG can arrive even after a correctly sized one.
// Inspect only Chromium's header. Leave unfamiliar encodings to the viewer.
function wrongFrameSize(data: string, size: Viewport) {
	const header = Buffer.from(data.slice(0, 1024), "base64");
	for (let i = 2; i + 9 <= header.length && header[i] === 0xff; ) {
		const marker = header[i + 1];
		if (marker === 0xc0 || marker === 0xc2)
			return header.readUInt16BE(i + 5) !== size.height || header.readUInt16BE(i + 7) !== size.width;
		if (marker === 0xda) break;
		i += 2 + header.readUInt16BE(i + 2);
	}
	return false;
}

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

// Keep only serializable metadata while Chromium releases the entire renderer.
export class SleepingTab {
	readonly id: string;
	readonly url: string;
	pinned: boolean;
	group?: TabGroup;
	waking?: Promise<Tab>;
	private saved: SavedTab;
	readonly position?: Point;
	constructor(saved: SavedTab, position?: Point) {
		this.saved = saved;
		this.position = position ?? saved.scroll;
		this.group = saved.group;
		this.id = saved.id;
		this.url = saved.url;
		this.pinned = !!saved.pinned;
	}
	save(active: boolean) {
		return {
			...this.saved,
			group: this.group,
			scroll: this.position,
			pinned: this.pinned || undefined,
			active: active || undefined,
		};
	}
	describe() {
		return {
			id: this.id,
			url: this.url,
			title: this.saved.title,
			...(this.group && { group: this.group }),
			pinned: this.pinned || undefined,
			sleeping: true,
		};
	}
}

function safeToSleep() {
	if (Reflect.get(document, Symbol.for("quangthai.browser.edited"))) return false;
	if (document.readyState !== "complete" || document.designMode === "on") return false;
	function clear(root: Document | ShadowRoot): boolean {
		for (const el of root.querySelectorAll("*")) {
			if (el.shadowRoot && !clear(el.shadowRoot)) return false;
			if (el instanceof HTMLMediaElement && !el.paused && !el.ended) return false;
			if (el instanceof HTMLElement && el.isContentEditable) return false;
			if (
				el instanceof HTMLInputElement &&
				((!["radio", "checkbox", "range", "color"].includes(el.type) && el.value !== el.defaultValue) ||
					el.checked !== el.defaultChecked ||
					el.files?.length)
			)
				return false;
			if (el instanceof HTMLTextAreaElement && el.value !== el.defaultValue) return false;
			if (el instanceof HTMLSelectElement) {
				const options = Array.from(el.options);
				const implicit = !el.multiple && !options.some((o) => o.defaultSelected);
				if (options.some((o, i) => o.selected !== (implicit ? i === 0 : o.defaultSelected))) return false;
			}
		}
		return true;
	}
	return clear(document);
}

export class Tab {
	inactiveSince = Date.now();
	restoreScroll?: Point;
	private fastUntil = 0;
	private checkScrollAt = 0;
	private checkingScroll = false;

	interact() {
		this.fastUntil = Date.now() + 1500;
		if (this.session) this.checkScrollAt = Date.now() + 350;
	}

	// Chromium may drop the final paint while screencast ACKs are pending.
	// Check once after the burst, only while watched. Never pair a DOM
	// offset with an old JPEG. The next poll will request a fresh stream.
	private async reconcileScroll() {
		const scroll = this.scroll;
		if (!scroll || this.checkingScroll) return;
		this.checkScrollAt = 0;
		this.checkingScroll = true;
		try {
			const position = await this.liveScroll();
			if (!position || this.scroll !== scroll || this.checkScrollAt) return;
			if (Math.round(scroll.x) !== position.x || Math.round(scroll.y) !== position.y) {
				this.feedback.clearTarget();
				this.stop();
			}
		} finally {
			this.checkingScroll = false;
		}
	}

	async snapshotForSleep() {
		if (!this.url || this.failed || this.arriving || this.pinned) return;
		if (this.unloaded) return new SleepingTab(this.save(false), this.restoreScroll);
		const url = this.page.url();
		if (url !== this.url) return;
		const frames = this.page.frames();
		if (!(await Promise.all(frames.map((frame) => frame.evaluate(safeToSleep)))).every((v) => v === true)) return;
		const position = await this.page.evaluate(() => ({ x: scrollX, y: scrollY }));
		if (url === this.page.url() && frames.length === this.page.frames().length)
			return new SleepingTab(this.save(false), position);
	}

	readonly id: string;
	pinned: boolean;
	group?: TabGroup;
	readonly editor = new StylePreview();
	readonly feedback = new AgentFeedback();
	readonly page: Page;
	readonly logs: ReturnType<typeof diagnostics>;
	private streamId = 0;
	private retryingStream = false;
	session?: Promise<CDPSession>;
	timer?: NodeJS.Timeout;
	frame?: string;
	revision = 0;
	debugRevision = 0;
	fitPane = true;
	measuredSize?: Viewport;
	testView?: { id: string; original: Viewport; size: Viewport };
	async restoreTestView() {
		const view = this.testView;
		if (!view) return;
		await this.resize(view.original);
		this.testView = undefined;
	}
	scroll?: Point;
	private lastScroll?: Point;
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
		this.group = saved?.group;
		this.restoreScroll = saved?.scroll;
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
			forgetTargets(page);
			if (frame !== page.mainFrame()) return;
			void this.editor.release();
			this.feedback.clearTarget();
			this.arriving = false;
			this.nextTitle = 0;
			this.lastScroll = undefined;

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

	async refreshTitle(watch: boolean) {
		// A frame poll shouldn't ask every renderer for its title on every frame.
		if (!watch || Date.now() >= this.nextTitle) {
			this.nextTitle = Date.now() + 1000;
			await this.readTitle();
		}
	}

	describe(watch: boolean) {
		const url = this.unloaded ? this.url : this.page.url();
		return {
			id: this.id,
			pinned: this.pinned || undefined,
			title: this.title,
			...(this.group && { group: this.group }),
			url,
			icon: watch ? this.icon : undefined,
			failed: this.failed ? this.url : undefined,
		};
	}

	save(active: boolean): SavedTab {
		const viewport = this.fitPane
			? undefined
			: (this.testView?.original ?? this.measuredSize ?? this.page.viewportSize() ?? undefined);
		return {
			id: this.id,
			pinned: this.pinned || undefined,
			url: this.url,
			title: this.title.slice(0, 300),
			group: this.group,
			scroll: this.restoreScroll ?? this.lastScroll,
			active: active || undefined,
			viewport,
		};
	}

	/** A workspace save or shutdown can precede the first streamed frame. */
	async liveScroll() {
		if (this.unloaded || this.arriving || this.failed || this.page.url() !== this.url) return;
		const url = this.url;
		let timer: NodeJS.Timeout | undefined;
		try {
			const position = await Promise.race([
				this.page.evaluate(() => ({ x: Math.round(scrollX), y: Math.round(scrollY) })),
				new Promise<undefined>((resolve) => {
					timer = setTimeout(() => resolve(undefined), 1000);
				}),
			]);
			if (this.url === url && this.page.url() === url) return position;
		} catch {
			// A navigating or closing page may only have a cached offset.
		} finally {
			clearTimeout(timer);
		}
	}

	/** Loads a reopened tab's page. One that fails shows Chromium's error page, as it would after a reload. */
	load() {
		if (this.unloaded) {
			this.unloaded = false;
			this.arriving = true;
			const done = () => {
				this.arriving = false;
			};
			const position = this.restoreScroll;
			this.restoreScroll = undefined;
			this.loading = this.page
				.goto(this.url, { waitUntil: "domcontentloaded" })
				.then(async () => {
					if (position)
						await this.page.evaluate(
							({ x, y }) => window.scrollTo({ left: x, top: y, behavior: "instant" }),
							position,
						);
				})
				.then(done, done);
		}
		return this.loading;
	}

	/** Another page is about to take the place of a reopened one: don't load that first. */
	skip() {
		this.unloaded = false;
		this.restoreScroll = undefined;
	}

	async resize({ width, height }: Viewport) {
		if (![width, height].every((size) => Number.isInteger(size) && size >= 100 && size <= 4096))
			throw new Error("Viewport dimensions must be integers between 100 and 4096");
		const current = this.page.viewportSize();
		if (current?.width === width && current.height === height) return;
		this.feedback.clearTarget();
		// A live screencast can keep encoding at the old width even when CDP
		// reports the new device size. Let the next watcher start a fresh stream.
		this.stop();
		this.revision = ++revision;
		await this.page.setViewportSize({ width, height });
	}

	// Only encode frames for panes that are actively watching. CDP can keep
	// pushing a full stream even for a hidden, animated tab.
	async watch() {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.stop(), 3000).unref();
		if (this.arriving) return;
		const streamId = this.streamId;
		this.session ??= this.start(streamId).catch((error) => {
			// Not kept: the next poll tries again.
			if (streamId === this.streamId) this.session = undefined;
			throw error;
		});
		try {
			await this.session;
			if (streamId === this.streamId) {
				this.retryingStream = false;
				if (this.checkScrollAt && Date.now() >= this.checkScrollAt) void this.reconcileScroll();
			}
		} catch (error) {
			if (streamId !== this.streamId) return;
			// A workflow may navigate while Chromium is attaching the new viewport's
			// screencast. Keep the tab metadata alive and let the next poll reattach.
			if (
				!this.retryingStream &&
				error instanceof Error &&
				error.message.includes("Not attached to an active page") &&
				!this.page.isClosed()
			) {
				this.retryingStream = true;
				return;
			}
			throw error;
		}
	}

	private async start(streamId: number) {
		const session = await this.page.context().newCDPSession(this.page);
		// Chromium can clamp the backing window to 500 px while the page itself
		// reports 390 px. Match the screencast surface to the input coordinate space.
		try {
			await session.send("Emulation.setVisibleSize", this.page.viewportSize() ?? viewport);
			let pending = 0;
			session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
				if (streamId !== this.streamId) return;
				pending++;
				if (pending > 1 || this.checkScrollAt || this.checkingScroll) this.checkScrollAt = Date.now() + 350;
				// Backpressure at the source. A passive animation needn't encode at monitor refresh rate.
				const delay = Date.now() < this.fastUntil ? 50 : 200;
				setTimeout(() => {
					if (streamId !== this.streamId) return;
					void session
						.send("Page.screencastFrameAck", { sessionId })
						.catch(() => {})
						.finally(() => {
							pending--;
						});
				}, delay).unref();
				const size = this.page.viewportSize();
				// The native window can finish resizing after setVisibleSize and restore
				// Chromium's minimum width. Correct the surface before showing that frame.
				if (
					size &&
					(metadata.deviceWidth !== size.width ||
						metadata.deviceHeight !== size.height ||
						wrongFrameSize(data, size))
				) {
					void session.send("Emulation.setVisibleSize", size).catch(() => {});
					return;
				}
				if (
					this.frame === data &&
					this.scroll?.x === metadata.scrollOffsetX &&
					this.scroll?.y === metadata.scrollOffsetY
				)
					return;
				this.frame = data;
				if (this.scroll && (this.scroll.x !== metadata.scrollOffsetX || this.scroll.y !== metadata.scrollOffsetY))
					this.feedback.clearTarget();
				this.scroll = { x: metadata.scrollOffsetX, y: metadata.scrollOffsetY };
				this.lastScroll = { x: Math.round(this.scroll.x), y: Math.round(this.scroll.y) };
				this.revision = ++revision;
			});
			await session.send("Page.startScreencast", { format: "jpeg", quality: 80 });
			return session;
		} catch (error) {
			await session.detach().catch(() => {});
			throw error;
		}
	}

	stop() {
		this.checkScrollAt = 0;
		this.streamId++;
		this.retryingStream = false;
		clearTimeout(this.timer);
		void this.session?.then((session) => session.detach()).catch(() => {});
		this.session = undefined;
		this.frame = undefined;
		this.scroll = undefined;
		this.revision = 0;
	}
}
