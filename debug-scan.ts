import { createHmac, randomBytes } from "node:crypto";
import type { DebugReport } from "./protocol.ts";
import type { Tab } from "./tab.ts";

const secret = randomBytes(32);
export async function scanPage(tab: Tab, expected?: string): Promise<DebugReport> {
	const url = tab.page.url();
	if (!/^https?:/.test(url)) throw new Error("Open a web page to scan.");
	const pageId = createHmac("sha256", secret).update(tab.id).update(url).digest("base64url");
	if (expected && expected !== pageId)
		throw new Error("The page changed. Return to the original page before rechecking.");
	const measure = tab.page.evaluate(() => {
		const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
		const root = document.documentElement;
		let brokenImages = 0;
		for (const image of document.images) {
			if (image.complete && !image.naturalWidth && (image.currentSrc || image.getAttribute("src"))) brokenImages++;
		}
		return {
			ready: document.readyState === "complete",
			brokenImages,
			overflowPx: Math.max(0, root.scrollWidth - root.clientWidth),
			loadMs: nav?.loadEventEnd ? Math.round(nav.loadEventEnd) : undefined,
		};
	});
	let timer: ReturnType<typeof setTimeout> | undefined;
	const data = await Promise.race([
		measure,
		new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error("Page did not respond. Try scanning again.")), 8000);
		}),
	]).finally(() => clearTimeout(timer));
	if (tab.page.url() !== url) throw new Error("The page changed during the scan.");
	if (![data.brokenImages, data.overflowPx, data.loadMs ?? 0].every((n) => Number.isSafeInteger(n) && n >= 0))
		throw new Error("Invalid measurements.");
	return { tab: tab.id, pageId, viewport: tab.page.viewportSize()!, ...data, ...tab.logs.issues() };
}
