import { randomUUID } from "node:crypto";
import type { JSHandle, Page } from "playwright";
import type { Point, StylePatch } from "./protocol.ts";

type Target = { element: HTMLElement | SVGElement; original: string | null; last: string | null };

// Run in the inspected document. Validate the whole patch before changing anything.
// Keep the original inline style in Chromium, including shorthand, order and priorities.
function paint(target: Target | null, patch: StylePatch) {
	if (!target) throw new Error("The element changed. Inspect it again.");
	const { element, original } = target;
	if (!element.isConnected || element.getAttribute("style") !== target.last)
		throw new Error("The element changed. Inspect it again.");
	const entries = Object.entries(patch);
	const allowed = [
		"background-color",
		"color",
		"font-size",
		"font-weight",
		"line-height",
		"padding",
		"margin",
		"border-radius",
		"gap",
	];
	for (const [property, value] of entries) {
		if (
			!allowed.includes(property) ||
			typeof value !== "string" ||
			value.length > 128 ||
			!CSS.supports(property, value)
		)
			throw new Error(`Invalid ${property}.`);
	}
	if (original === null) element.removeAttribute("style");
	else element.setAttribute("style", original);
	for (const [property, value] of entries) element.style.setProperty(property, value, "important");
	target.last = element.getAttribute("style");
	const { x, y, width, height } = element.getBoundingClientRect();
	return { region: { x, y, width, height }, scroll: { x: window.scrollX, y: window.scrollY } };
}

export class StylePreview {
	private target?: { id: string; handle: JSHandle<Target | null>; dirty: boolean };
	async select(page: Page, { x, y }: Point, selector: string) {
		const handle = await page.evaluateHandle(
			({ x, y, selector }) => {
				const element = document.elementFromPoint(x, y);
				if (!(element instanceof HTMLElement || element instanceof SVGElement) || !element.matches(selector))
					return null;
				const original = element.getAttribute("style");
				return { element, original, last: original };
			},
			{ x, y, selector },
		);
		const id = randomUUID();
		this.target = { id, handle, dirty: false };
		return id;
	}
	async apply(id: string, patch: StylePatch) {
		const target = this.target;
		if (!target || target.id !== id) throw new Error("Select the element again.");
		target.dirty = true;
		return target.handle.evaluate(paint, patch);
	}
	async reset(id: string) {
		const target = this.target;
		if (target?.id !== id || !target.dirty) return;
		await target.handle.evaluate(paint, {});
		target.dirty = false;
	}
	async release() {
		const target = this.target;
		this.target = undefined;
		if (!target) return;
		if (target.dirty) await target.handle.evaluate(paint, {}).catch(() => {});
		await target.handle.dispose().catch(() => {});
	}
}
