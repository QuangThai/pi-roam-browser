import type { Page } from "playwright";
import type { PerformanceReport } from "./protocol.ts";

// Executed in the main document. Return measurements only, never resource names or elements.
async function measure(record: boolean): Promise<PerformanceReport> {
	const supported = PerformanceObserver.supportedEntryTypes;
	function buffered(type: string) {
		if (!supported.includes(type)) return [];
		const observer = new PerformanceObserver(() => {});
		try {
			observer.observe({ type, buffered: true });
			return observer.takeRecords();
		} finally {
			observer.disconnect();
		}
	}
	function layoutShift() {
		if (!supported.includes("layout-shift")) return;
		let first = 0,
			last = 0,
			score = 0,
			peak = 0;
		for (const entry of buffered("layout-shift") as (PerformanceEntry & {
			hadRecentInput: boolean;
			value: number;
		})[]) {
			if (entry.hadRecentInput) continue;
			if (!score || entry.startTime - last >= 1000 || entry.startTime - first >= 5000) {
				first = entry.startTime;
				score = 0;
			}
			last = entry.startTime;
			score += entry.value;
			peak = Math.max(peak, score);
		}
		return Math.round(peak * 1000) / 1000;
	}
	function ms(value?: number) {
		return value && value > 0 ? Math.round(value * 10) / 10 : undefined;
	}
	async function sample() {
		const frames = [0, 0, 0, 0, 0];
		const start = performance.now();
		let previous = start,
			gap = 0,
			handle = 0,
			count = 0,
			longest = 0,
			blocking = 0;
		function frame() {
			const now = performance.now();
			const i = Math.floor((now - start) / 1000);
			if (i >= frames.length) return;
			frames[i]++;
			gap = Math.max(gap, now - previous);
			previous = now;
			handle = requestAnimationFrame(frame);
		}
		function collect(entries: PerformanceEntry[]) {
			for (const entry of entries) {
				if (entry.startTime < start || entry.startTime >= start + 5000) continue;
				count++;
				longest = Math.max(longest, entry.duration);
				blocking += Math.max(0, Math.min(entry.duration, start + 5000 - entry.startTime) - 50);
			}
		}
		const observer = supported.includes("longtask")
			? new PerformanceObserver((list) => collect(list.getEntries()))
			: undefined;
		try {
			observer?.observe({ type: "longtask" });
			handle = requestAnimationFrame(frame);
			await new Promise((resolve) => setTimeout(resolve, 5000));
			if (observer) collect(observer.takeRecords());
			return {
				elapsedMs: Math.round(performance.now() - start),
				framesPerSecond: frames,
				maxFrameGapMs: ms(Math.max(gap, start + 5000 - previous)),
				longTasks: observer ? count : undefined,
				longestTaskMs: ms(longest),
				blockingMs: observer ? Math.round(blocking) : undefined,
			};
		} finally {
			cancelAnimationFrame(handle);
			observer?.disconnect();
		}
	}
	const recording = record ? await sample() : undefined;
	const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
	const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
	const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
	return {
		ttfbMs: ms(nav?.responseStart),
		fcpMs: ms(performance.getEntriesByName("first-contentful-paint", "paint")[0]?.startTime),
		lcpMs: ms(buffered("largest-contentful-paint").at(-1)?.startTime),
		cls: layoutShift(),
		domReadyMs: ms(nav?.domContentLoadedEventEnd),
		loadMs: ms(nav?.loadEventEnd),
		elements: document.getElementsByTagName("*").length,
		heapMiB: heap ? Math.round((heap / 1048576) * 10) / 10 : undefined,
		resources: resources.length,
		transferKiB: Math.round(resources.reduce((sum, r) => sum + r.transferSize, 0) / 1024),
		scripts: resources.filter((r) => r.initiatorType === "script").length,
		images: resources.filter((r) => r.initiatorType === "img").length,
		recording,
	};
}

const pending = new WeakSet<Page>();
export async function profilePage(page: Page, record: boolean) {
	if (pending.has(page)) throw new Error("A profile is already running on this tab.");
	pending.add(page);
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const report = await Promise.race([
			page.evaluate(measure, record),
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new Error("Page did not respond. Try again.")), 10000);
			}),
		]);
		const { recording, ...metrics } = report;
		const { framesPerSecond, ...runtime } = recording ?? {};
		if (
			!!recording !== record ||
			(record && (!Array.isArray(framesPerSecond) || framesPerSecond.length !== 5)) ||
			![...Object.values(metrics), ...Object.values(runtime), ...(framesPerSecond ?? [])].every(
				(v) => v === undefined || (Number.isFinite(v) && v >= 0),
			)
		)
			throw new Error("Invalid page measurements.");
		return report;
	} finally {
		clearTimeout(timer);
		pending.delete(page);
	}
}
