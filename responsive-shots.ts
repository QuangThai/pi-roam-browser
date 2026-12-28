import type { ConsoleMessage, Page, Request } from "playwright";
import { hardReload } from "./browser-page.ts";
import { safeUrl } from "./network-detail.ts";
import type { Device, DeviceShot, Point, Verification, VerifiedShot } from "./protocol.ts";

function checkSizes(sizes: Device[], least: number) {
	if (sizes.length < least || sizes.length > 4 || sizes.some((s) => s.width * s.height > 4_000_000))
		throw new Error(`Choose ${least} to 4 sizes up to 4 megapixels each.`);
}

const readScroll = () => ({ x: scrollX, y: scrollY });
const scrollTo = ({ x, y }: Point) => window.scrollTo({ left: x, top: y, behavior: "instant" });
const readOverflow = () => Math.max(0, document.documentElement.scrollWidth - innerWidth);

/** Runs `work` while the page may be resized, then puts its size and scroll position back. */
async function restoring<T>(page: Page, work: (scroll: Point) => Promise<T>) {
	const size = page.viewportSize()!;
	const at = safeUrl(page.url());
	const scroll = await page.evaluate(readScroll);
	try {
		return await work(scroll);
	} finally {
		if (!page.isClosed()) {
			await page.setViewportSize(size);
			if (safeUrl(page.url()) === at) await page.evaluate(scrollTo, scroll).catch(() => {});
		}
	}
}

export async function responsiveShots(page: Page, sizes: Device[]) {
	checkSizes(sizes, 2);
	const url = page.url();
	return restoring(page, async () => {
		const shots: DeviceShot[] = [];
		let bytes = 0;
		for (const { width, height, name } of sizes) {
			await page.setViewportSize({ width, height });
			await page.evaluate(scrollTo, { x: 0, y: 0 });
			await page.waitForTimeout(180);
			const overflow = await page.evaluate(readOverflow);
			const image = await page.screenshot({ type: "jpeg", quality: 82, scale: "css", timeout: 5000 });
			if (page.url() !== url) throw new Error("The page navigated. Try again.");
			bytes += image.length;
			if (bytes > 6 * 1024 * 1024) throw new Error("Preview too large. Choose smaller sizes.");
			shots.push({ width, height, name, overflow, jpeg: image.toString("base64") });
		}
		return shots;
	});
}

/** Listens for problems and for requests under way, from before the reload until `stop`. */
function observe(page: Page) {
	const errors: string[] = [];
	const failed: string[] = [];
	const pending = new Set<Request>();
	let last = Date.now();
	function add(list: string[], value: string) {
		if (list.length < 100) list.push(value.slice(0, 500));
	}
	function started(request: Request) {
		// Streams stay open for as long as the page does, as a dev server's hot reload does.
		if (["eventsource", "websocket", "media", "ping"].includes(request.resourceType())) return;
		pending.add(request);
		last = Date.now();
	}
	function ended(request: Request) {
		if (pending.delete(request)) last = Date.now();
	}
	function report(request: Request, status: string) {
		add(failed, `${request.method()} ${status} ${request.resourceType()} ${safeUrl(request.url())}`);
	}
	const listeners = {
		request: started,
		requestfinished(request: Request) {
			ended(request);
		},
		requestfailed(request: Request) {
			ended(request);
			const reason = request.failure()?.errorText ?? "failed";
			// The reload itself cuts off what the page was still fetching.
			if (reason !== "net::ERR_ABORTED") report(request, reason);
		},
		response(response: { status(): number; request(): Request }) {
			if (response.status() >= 400) report(response.request(), String(response.status()));
		},
		console(message: ConsoleMessage) {
			// Chromium repeats every failed request in the console. It is counted as a request already.
			if (message.type() === "error" && !message.text().startsWith("Failed to load resource:"))
				add(errors, message.text());
		},
		pageerror(error: Error) {
			add(errors, error.stack ?? error.message);
		},
	};
	const events = Object.entries(listeners) as [keyof typeof listeners, (value: never) => void][];
	for (const [event, listener] of events) page.on(event as "request", listener as never);
	return {
		errors,
		failed,
		/** Waits until nothing has been fetched for a moment, or `limit` has passed. */
		async quiet(limit: number) {
			const end = Date.now() + limit;
			while (Date.now() < end) {
				if (!pending.size && Date.now() - last >= 300) return true;
				await page.waitForTimeout(50);
			}
			return false;
		},
		stop() {
			for (const [event, listener] of events) page.off(event as "request", listener as never);
		},
	};
}

/** Require three matching samples. Vary the interval to avoid sampling periodic motion in lockstep. */
async function settledPicture(page: Page, limit: number) {
	const end = Date.now() + limit;
	const take = () =>
		page.screenshot({ type: "png", scale: "css", animations: "disabled", caret: "hide", timeout: 5000 });
	let image = await take();
	let matches = 0;
	while (Date.now() < end) {
		await page.waitForTimeout(matches ? 220 : 150);
		const next = await take();
		matches = next.equals(image) ? matches + 1 : 0;
		if (matches === 2) return { image, still: true };
		image = next;
	}
	return { image, still: false };
}

/**
 * Reloads the page and pictures it at each size, with the errors and failed requests of that load. Two runs are
 * comparable because both take exactly these steps.
 */
export async function verifyPage(page: Page, sizes: Device[], at?: Point): Promise<Verification> {
	checkSizes(sizes, 1);
	const url = safeUrl(page.url());
	return restoring(page, async (own) => {
		const scroll = at ?? own;
		const seen = observe(page);
		const shots: VerifiedShot[] = [];
		let bytes = 0;
		// A page that polls is never quiet: find that out once, not again at every size.
		let patience = 4000;
		try {
			// Past the cache: a stylesheet kept from before the change would verify as unchanged.
			await hardReload(page, undefined, 15_000);
			await page.waitForLoadState("load", { timeout: 5000 }).catch(() => {});
			for (const { width, height, name } of sizes) {
				await page.setViewportSize({ width, height });
				const idle = await seen.quiet(patience);
				patience = idle ? 1500 : 300;
				await page.evaluate(scrollTo, scroll);
				// What scrolling brought into view may load now and make the page longer.
				const loaded = await seen.quiet(patience);
				await page.evaluate(scrollTo, scroll);
				const { image, still } = await settledPicture(page, 2500);
				if (safeUrl(page.url()) !== url) throw new Error("The page opened another address after reloading.");
				bytes += image.length;
				if (bytes > 8 * 1024 * 1024) throw new Error("Pictures too large. Choose fewer or smaller sizes.");
				shots.push({
					name,
					width,
					height,
					overflow: await page.evaluate(readOverflow),
					scroll: await page.evaluate(readScroll),
					stable: idle && loaded && still,
					png: image.toString("base64"),
				});
			}
			return { url, scroll, shots, errors: seen.errors, failed: seen.failed };
		} finally {
			seen.stop();
		}
	});
}
