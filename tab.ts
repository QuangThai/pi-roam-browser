import { randomUUID } from "node:crypto";
import type { CDPSession, Page } from "playwright";
import { AgentFeedback } from "./agent-feedback.ts";
import { diagnostics } from "./browser-page.ts";
import type { Point, Viewport } from "./protocol.ts";
import { isWebPage, type SavedTab } from "./saved-tabs.ts";
import { StylePreview } from "./style-preview.ts";

// Before a pane connects, agent-only tabs still need a deterministic viewport.
export const viewport = { width: 1280, height: 800 };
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

export class Tab {
	readonly id: string;
	pinned: boolean;
	readonly editor = new StylePreview();
	readonly feedback = new AgentFeedback();
	readonly page: Page;
	readonly logs: ReturnType<typeof diagnostics>;
	private streamId = 0;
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
		const streamId = this.streamId;
		this.session ??= this.start(streamId).catch((error) => {
			// Not kept: the next poll tries again.
			if (streamId === this.streamId) this.session = undefined;
			throw error;
		});
		await this.session;
	}

	private async start(streamId: number) {
		const session = await this.page.context().newCDPSession(this.page);
		// Chromium can clamp the backing window to 500 px while the page itself
		// reports 390 px. Match the screencast surface to the input coordinate space.
		try {
			await session.send("Emulation.setVisibleSize", this.page.viewportSize() ?? viewport);
			session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
				void session.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
				if (streamId !== this.streamId) return;
				const size = this.page.viewportSize();
				// The native window can finish resizing after setVisibleSize and restore
				// Chromium's minimum width. Correct the surface before showing that frame.
				if (size && (metadata.deviceWidth !== size.width || metadata.deviceHeight !== size.height)) {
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
		this.streamId++;
		clearTimeout(this.timer);
		void this.session?.then((session) => session.detach()).catch(() => {});
		this.session = undefined;
		this.frame = undefined;
		this.scroll = undefined;
		this.revision = 0;
	}
}
