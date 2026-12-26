import type { Page } from "playwright";
import type { Device, DeviceShot } from "./protocol.ts";

export async function responsiveShots(page: Page, sizes: Device[]) {
	if (sizes.length < 2 || sizes.length > 4 || sizes.some((s) => s.width * s.height > 4_000_000))
		throw new Error("Choose 2 to 4 sizes up to 4 megapixels each.");
	const original = page.viewportSize()!;
	const url = page.url();
	const scroll = await page.evaluate(() => ({ left: scrollX, top: scrollY }));
	const shots: DeviceShot[] = [];
	let bytes = 0;
	try {
		for (const { width, height, name } of sizes) {
			await page.setViewportSize({ width, height });
			await page.evaluate(() => window.scrollTo({ left: 0, top: 0, behavior: "instant" }));
			await page.waitForTimeout(180);
			const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth));
			const image = await page.screenshot({ type: "jpeg", quality: 82, scale: "css", timeout: 5000 });
			if (page.url() !== url) throw new Error("The page navigated. Try again.");
			bytes += image.length;
			if (bytes > 6 * 1024 * 1024) throw new Error("Preview too large. Choose smaller sizes.");
			shots.push({ width, height, name, overflow, jpeg: image.toString("base64") });
		}
		return shots;
	} finally {
		if (!page.isClosed()) {
			await page.setViewportSize(original);
			if (page.url() === url) await page.evaluate((pos) => window.scrollTo({ ...pos, behavior: "instant" }), scroll);
		}
	}
}
