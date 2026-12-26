import { createHmac, randomBytes } from "node:crypto";
import type { Page } from "playwright";
import type { RecorderInput } from "./protocol.ts";

const secrets = new WeakMap<AbortController, Buffer>();

// Suggest unique CSS anchors for explicit saves. Never include text or field values in a workflow.
export async function recorderStep(
	page: Page,
	access: AbortController,
	tab: string,
	input: RecorderInput,
	replay: string | undefined,
	check: () => void,
	suggest = false,
) {
	const url = page.url();
	if (!/^https?:/.test(url)) throw new Error("Open a web page first.");
	const target = await page.evaluate((input) => {
		const node = input.kind === "key" ? document.activeElement : document.elementFromPoint(input.x, input.y);
		if (!node || node.closest("iframe,object,embed,input[type=file]")) return;
		const path: string[] = [];
		let current: Element | null = node;
		while (current && path.length < 32) {
			const parent: Element | null = current.parentElement;
			path.push(
				JSON.stringify([
					current.localName,
					current.id.slice(0, 256),
					parent ? Array.prototype.indexOf.call(parent.children, current) : 0,
				]),
			);
			current = parent;
		}
		const control = node.closest("a,button,input,select,textarea,[role],label") ?? node;
		const tag = control.localName;
		function selectorFor(el: Element) {
			const path: string[] = [];
			let current: Element | null = el;
			while (current && path.length < 16) {
				const name = CSS.escape(current.localName);
				for (const attr of ["data-testid", "data-test", "id", "name"]) {
					const value = current.getAttribute(attr);
					if (!value || !/^[a-zA-Z_][\w:-]{0,63}$/.test(value) || /[\w-]{32}/.test(value)) continue;
					const candidate = attr === "id" ? `${name}#${CSS.escape(value)}` : `${name}[${attr}="${value}"]`;
					if (document.querySelectorAll(candidate).length === 1) return [candidate, ...path].join(" > ");
				}
				const parent: Element | null = current.parentElement;
				path.unshift(
					parent ? `${name}:nth-child(${Array.prototype.indexOf.call(parent.children, current) + 1})` : name,
				);
				current = parent;
			}
			return current ? undefined : path.join(" > ");
		}
		const text =
			(input.kind === "click" || (input.kind === "key" && input.key === "Enter")) &&
			!control.closest("input,textarea,[contenteditable]")
				? control.textContent?.trim().slice(0, 256)
				: undefined;
		return {
			selector: selectorFor(input.kind === "key" ? node : control),
			path,
			tag,
			text,
			role: control.getAttribute("role"),
			type: control.getAttribute("type"),
			href: control.getAttribute("href"),
			label: control.getAttribute("aria-label"),
			width: innerWidth,
			height: innerHeight,
		};
	}, input);
	check();
	if (!target || page.url() !== url) throw new Error("Page or target unavailable. Record this step again.");
	let secret = secrets.get(access);
	if (!secret) {
		secret = randomBytes(32);
		secrets.set(access, secret);
	}
	const signature = createHmac("sha256", secret)
		.update(JSON.stringify([tab, url, input, target]))
		.digest("base64url");
	if (!replay) {
		const parsed = new URL(url);
		return {
			recorded: {
				signature,
				tag: /^[a-z][a-z0-9-]{0,31}$/.test(target.tag) ? target.tag : "element",
				...(suggest ? { selector: target.selector, route: parsed.origin + parsed.pathname } : {}),
			},
		};
	}
	if (signature !== replay)
		throw new Error("Page, viewport or target changed. Restore the starting state and try again.");
	if (input.kind === "click") await page.mouse.click(input.x, input.y);
	else if (input.kind === "key") await page.keyboard.press(input.key);
	else {
		await page.mouse.move(input.x, input.y);
		check();
		if (page.url() !== url) throw new Error("Page changed.");
		await page.mouse.wheel(input.dx, input.dy);
	}
	return {};
}
