import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import type { Page, Request } from "playwright";
import { agentLocator, readPage } from "./agent-targets.ts";
import { networkDetail, requestTiming, safeUrl } from "./network-detail.ts";
import type { Command, Panel, Point, Region, Reply } from "./protocol.ts";

// Track requests from their start, not just their response: a request made during
// takeover can complete after the agent has been allowed back in.
export function diagnostics(page: Page, paused: () => boolean) {
	const panels: Record<Panel, string[]> = { console: [], errors: [], network: [] };
	const privatePanels: Record<Panel, string[]> = { console: [], errors: [], network: [] };
	const records: { id: string; request: Request; private: boolean; status: string }[] = [];
	const requests = new WeakMap<Request, boolean>();
	// Keep document counters separate from the rolling panels. No private event content is retained.
	let documentId = 0;
	const documents = new WeakMap<Request, number>();
	function counters() {
		return { errors: 0, failed: 0, clientErrors: 0, serverErrors: 0, incomplete: paused() };
	}
	let issues = counters();
	function record(panel: Panel, value: string) {
		const entries = (paused() ? privatePanels : panels)[panel];
		entries.push(value.slice(0, 2048));
		if (entries.length > 100) entries.shift();
	}
	function network(request: Request, status: string) {
		if (requests.get(request) !== paused()) return;
		if (!paused() && documents.get(request) === documentId) {
			if (/^5\d\d$/.test(status)) issues.serverErrors++;
			else if (/^4\d\d$/.test(status)) issues.clientErrors++;
			else if (!/^\d{3}$/.test(status)) issues.failed++;
		}
		records.push({ id: randomUUID(), request, private: paused(), status });
		const same = records.filter((r) => r.private === paused());
		if (same.length > 100) records.splice(records.indexOf(same[0]), 1);
		record("network", `${request.method()} ${status} ${request.resourceType()} ${safeUrl(request.url())}`);
	}
	page.on("request", (request) => {
		if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
			documentId++;
			issues = counters();
		}
		documents.set(request, documentId);
		requests.set(request, paused());
	});
	page.on("response", (response) => network(response.request(), String(response.status())));
	page.on("requestfailed", (request) => network(request, request.failure()?.errorText ?? "failed"));
	page.on("console", (message) => {
		if (!paused() && message.type() === "error") issues.errors++;
		record("console", `${message.type()}: ${message.text()}`);
		if (message.type() === "error") record("errors", message.text());
	});
	page.on("pageerror", (error) => {
		if (!paused()) issues.errors++;
		record("errors", error.stack ?? error.message);
	});
	return {
		issues() {
			return { ...issues };
		},
		summary() {
			const visible = records.filter((r) => !r.private || paused()).slice(-100);
			return {
				requestIds: visible.map((r) => r.id),
				requests: visible.map(({ request, status }) => {
					const url = safeUrl(request.url());
					return {
						method: request.method(),
						status: /^\d{3}$/.test(status) ? status : "Failed",
						type: request.resourceType(),
						domain: URL.canParse(url) ? new URL(url).host : "Other",
						timing: requestTiming(request),
					};
				}),
			};
		},
		async detail(id: string) {
			const item = records.find((r) => r.id === id);
			if (!item || (item.private && !paused())) throw new Error("Request no longer available.");
			const detail = await networkDetail(item.request);
			if (!records.includes(item)) throw new Error("Request no longer available.");
			return detail;
		},
		read(panel: Panel) {
			return paused() ? panels[panel].concat(privatePanels[panel]).slice(-100) : panels[panel].slice();
		},
		clear(panel: Panel) {
			if (panel === "network") records.length = 0;
			panels[panel].length = 0;
			privatePanels[panel].length = 0;
		},
		clearPrivate() {
			issues.incomplete = true;
			for (let i = records.length - 1; i >= 0; i--) if (records[i].private) records.splice(i, 1);
			for (const entries of Object.values(privatePanels)) entries.length = 0;
		},
	};
}

async function projectFile(folder: string, path: string, download: boolean) {
	const root = await realpath(folder);
	const target = resolve(folder, path);
	// Downloads are created exclusively, so canonicalize their existing parent.
	const file = download ? join(await realpath(dirname(target)), basename(target)) : await realpath(target);
	const local = relative(root, file);
	if (!local || isAbsolute(local) || local === ".." || local.startsWith(`..${sep}`))
		throw new Error("File must be inside the project folder");
	if (!download && !(await stat(file)).isFile()) throw new Error("Upload a regular file");
	return file;
}

function capture(page: Page, signal?: AbortSignal) {
	return page.screenshot({ type: "jpeg", quality: 85, signal }).then((image) => image.toString("base64"));
}

// Runs in the page. Return selected metadata rather than copying inputs or an entire DOM subtree.
function describeElement({ x, y, expected, advanced }: Point & { expected?: string; advanced?: boolean }) {
	const element = document.elementFromPoint(x, y);
	if (!element) return;
	const path: string[] = [];
	let node: Element | null = element;
	while (node) {
		if (node.id) {
			path.unshift(`#${CSS.escape(node.id)}`);
			break;
		}
		const parent: Element | null = node.parentElement;
		const index = parent ? Array.from(parent.children).indexOf(node) + 1 : 0;
		path.unshift(node.localName + (index ? `:nth-child(${index})` : ""));
		node = parent;
	}
	const selector = path.join(" > ");
	// Inspection can be sent to chat. Bound the walk and omit editable and hidden subtrees.
	const omit = "script,style,template,noscript,textarea,select,[contenteditable],[hidden]";
	let text = "";
	if (!element.closest(omit)) {
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
			acceptNode(node) {
				return node instanceof Element && node.matches(omit) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
			},
		});
		for (let i = 0; i < 2000 && text.length < 300; i++) {
			const child = walker.nextNode();
			if (!child) break;
			if (child.nodeType === Node.TEXT_NODE) text += child.nodeValue?.slice(0, 300 - text.length) ?? "";
		}
	}
	let html: string | undefined;
	if (expected !== undefined) {
		if (selector !== expected) throw new Error("The element changed. Select it again.");
		// Export only on explicit request, excluding form state, scripts and inline event handlers.
		if (element.closest(omit)) throw new Error("Choose a visible element.");
		const copy = element.cloneNode(true) as Element;
		for (const child of copy.querySelectorAll(omit)) child.remove();
		for (const item of [copy, ...copy.querySelectorAll("*")]) {
			for (const attr of [...item.attributes]) {
				if (/^(on|data-)|^(value|checked|selected|srcdoc|nonce)$/i.test(attr.name)) item.removeAttribute(attr.name);
			}
		}
		html = copy.outerHTML;
		if (html.length > 65536) throw new Error("HTML exceeds 64 KiB. Select a smaller element.");
	}
	const style = getComputedStyle(element);
	const styles = Object.fromEntries(
		[
			"display",
			"position",
			"color",
			"background-color",
			"font-family",
			"font-size",
			"font-weight",
			"line-height",
			"padding",
			"margin",
			"gap",
			"border",
			"border-radius",
			"width",
			"height",
		].map((key) => [key, style.getPropertyValue(key)]),
	);
	const { x: left, y: top, width, height } = element.getBoundingClientRect();
	const region = { x: left, y: top, width, height };
	// Keep additional details local to the owner's panel. Avoid arbitrary attributes,
	// generated content, custom properties and resource URLs.
	function panelDetails(target: Element) {
		const names = [
			...Object.keys(styles),
			"box-sizing",
			"min-width",
			"max-width",
			"min-height",
			"max-height",
			"overflow-x",
			"overflow-y",
			"z-index",
			"visibility",
			"opacity",
			"transform",
			"transform-origin",
			"flex-direction",
			"flex-wrap",
			"flex-grow",
			"flex-shrink",
			"flex-basis",
			"justify-content",
			"align-items",
			"align-self",
			"align-content",
			"grid-template-columns",
			"grid-template-rows",
			"column-gap",
			"row-gap",
			"order",
			"object-fit",
			"text-align",
			"text-transform",
			"white-space",
			"letter-spacing",
			"word-break",
			"text-overflow",
			"box-shadow",
			"pointer-events",
			"outline",
		];
		for (const edge of ["top", "right", "bottom", "left"])
			names.push(edge, `margin-${edge}`, `border-${edge}-width`, `padding-${edge}`);
		const computed = Object.fromEntries(names.sort().map((key) => [key, style.getPropertyValue(key).slice(0, 512)]));
		const path: string[] = [];
		let ancestor: Element | null = target;
		while (ancestor && path.length < 8) {
			path.unshift(ancestor.localName + (ancestor.id ? `#${CSS.escape(ancestor.id.slice(0, 80))}` : ""));
			ancestor = ancestor.parentElement;
		}
		if (ancestor) path.unshift("…");
		const attributes: Record<string, string> = {};
		for (const key of [
			"role",
			"aria-label",
			"aria-labelledby",
			"aria-describedby",
			"aria-hidden",
			"aria-expanded",
			"aria-disabled",
			"aria-required",
			"alt",
			"tabindex",
			"disabled",
			"required",
			"inert",
		]) {
			const value = target.getAttribute(key);
			if (value !== null) attributes[key] = value.slice(0, 256) || "(empty)";
		}
		return { computed, path, attributes };
	}
	const details = {
		selector,
		tag: element.localName,
		classes: element.getAttribute("class"),
		role: element.getAttribute("role"),
		label: element.getAttribute("aria-label"),
		text: text.trim(),
	};
	return {
		html,
		advanced: advanced ? panelDetails(element) : undefined,
		selector,
		tag: details.tag,
		classes: details.classes,
		element: JSON.stringify(details),
		region,
		styles,
		scroll: { x: window.scrollX, y: window.scrollY },
	};
}

function selectedRegion(point: Point & Partial<Region>, element?: Region): Region {
	if (point.width && point.height) return { x: point.x, y: point.y, width: point.width, height: point.height };
	if (!element) throw new Error("No element at this point");
	return element;
}

/** Reloads past the cache and service workers, which Playwright's own reload has no option for. */
export async function hardReload(page: Page, signal?: AbortSignal, timeout?: number) {
	const session = await page.context().newCDPSession(page);
	try {
		signal?.throwIfAborted();
		await Promise.all([
			// Unlike waiting for the event alone, this rejects as an ordinary reload does when the page can't be fetched.
			page.waitForNavigation({ waitUntil: "domcontentloaded", signal, timeout }),
			session.send("Page.reload", { ignoreCache: true }),
		]);
	} finally {
		await session.detach().catch(() => {});
	}
}

export async function pageAction(page: Page, command: Command, folder: string, signal?: AbortSignal): Promise<Reply> {
	const navigation = { waitUntil: "domcontentloaded", signal } as const;
	switch (command.action) {
		case "new":
		case "navigate": {
			if (!command.url) break;
			const url = new URL(command.url);
			if (!["http:", "https:"].includes(url.protocol) && url.href !== "about:blank")
				throw new Error("Only HTTP and HTTPS URLs are allowed");
			await page.goto(url.href, navigation);
			break;
		}
		case "back":
			await page.goBack(navigation);
			break;
		case "forward":
			await page.goForward(navigation);
			break;
		case "reload":
			await (command.hard ? hardReload(page, signal) : page.reload(navigation));
			break;
		case "click":
			await agentLocator(page, command.selector, signal).click({ signal });
			break;
		case "fill":
			await agentLocator(page, command.selector, signal).fill(command.text, { signal });
			break;
		case "type":
			await page.keyboard.type(command.text);
			break;
		case "key":
			await page.keyboard.press(command.key);
			break;
		case "mouse": {
			const { x, y, event, button } = command;
			if (event === "click") await page.mouse.click(x, y, { button });
			else {
				await page.mouse.move(x, y);
				signal?.throwIfAborted();
				if (event === "down") await page.mouse.down({ button });
				if (event === "up") await page.mouse.up({ button });
			}
			break;
		}
		case "scroll":
			if (command.x !== undefined && command.y !== undefined) await page.mouse.move(command.x, command.y);
			else {
				// A resize may leave the last pointer position outside the new surface.
				const size = page.viewportSize();
				if (size) await page.mouse.move(Math.floor(size.width / 2), Math.floor(size.height / 2));
			}
			signal?.throwIfAborted();
			await page.mouse.wheel(command.dx, command.dy);
			break;
		case "evaluate":
			return { result: await page.evaluate(command.script) };
		case "capture": {
			// Bound the actual capture rectangle even if the page keeps growing.
			const size = command.full
				? await page.evaluate(() => ({
						width: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0, innerWidth),
						height: Math.max(
							document.documentElement.scrollHeight,
							document.body?.scrollHeight ?? 0,
							innerHeight,
						),
					}))
				: page.viewportSize()!;
			const { width, height } = size;
			if (
				!Number.isSafeInteger(width) ||
				!Number.isSafeInteger(height) ||
				width < 1 ||
				height < 1 ||
				width > 32768 ||
				height > 32768 ||
				width * height > 24_000_000
			)
				throw new Error("Page too large to capture. Try the viewport or a region.");
			const image = await page.screenshot({
				type: "png",
				scale: "css",
				fullPage: command.full,
				clip: command.full ? { x: 0, y: 0, width, height } : undefined,
				timeout: 15000,
			});
			if (image.length > 8 * 1024 * 1024) throw new Error("Screenshot exceeds 8 MB. Try a smaller viewport.");
			return { png: image.toString("base64") };
		}
		case "screenshot":
			return { screenshot: await capture(page, signal) };
		case "read":
			return { result: await readPage(page, command, signal) };
		case "elementHTML": {
			const info = await page.evaluate(describeElement, { x: command.x, y: command.y, expected: command.selector });
			if (!info?.html) throw new Error("Select the element again.");
			return { result: info.html };
		}
		case "inspect":
		case "annotate": {
			const { x, y } = command;
			const info = await page.evaluate(
				describeElement,
				command.action === "annotate"
					? { x: x + (command.width ?? 0) / 2, y: y + (command.height ?? 0) / 2 }
					: { x, y, advanced: !signal },
			);
			if (command.action === "inspect")
				return {
					inspection:
						!signal && info
							? {
									selector: info.selector,
									advanced: info.advanced,
									tag: info.tag,
									classes: info.classes,
									styles: info.styles,
									scroll: info.scroll,
									region: info.region,
								}
							: undefined,
					result: info
						? `${info.element}\n${JSON.stringify({ region: info.region, styles: info.styles }, null, 2)}`
						: "No element at this point",
				};
			if (command.expected && info?.selector !== command.expected)
				throw new Error("The element changed. Select it again.");
			const region = selectedRegion(command, info?.region);
			return {
				annotation: {
					element: info?.element,
					styles: info?.styles,
					scroll: info?.scroll,
					region,
					viewport: page.viewportSize()!,
					url: page.url(),
					comment: "",
					screenshot: await capture(page, signal),
				},
			};
		}
		case "upload": {
			const path = await projectFile(folder, command.path, false);
			await page.locator(command.selector).setInputFiles(path, { signal });
			break;
		}
		case "download": {
			const path = await projectFile(folder, command.path, true);
			const [download] = await Promise.all([
				page.waitForEvent("download", { signal }),
				page.locator(command.selector).click({ signal }),
			]);
			const source = await download.createReadStream();
			signal?.throwIfAborted();
			await pipeline(source, createWriteStream(path, { flags: "wx" }), { signal });
			break;
		}
		default:
			throw new Error(`Unknown page action: ${command.action}`);
	}
	return { result: page.url() };
}
