// Pictures of the pane in a disposable Pi Roam, light and dark, into shots/ (git-ignored):
//   npm run shots -- [--theme <a theme plugin's folder>] [--name <prefix>]
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { TEST_MODEL_PROVIDER, testServer } from "@earendil-works/pi-roam/v1/testing";
import { chromium, type Page } from "playwright";
import { localServer, pluginRoot } from "./plugin-root.ts";
import { session } from "./session.ts";

const { values } = parseArgs({
	options: {
		audit: { type: "boolean" },
		settings: { type: "boolean" },
		checks: { type: "boolean" },
		matrix: { type: "boolean" },
		controls: { type: "boolean" },
		core: { type: "boolean" },
		theme: { type: "string" },
		name: { type: "string", default: "pane" },
	},
});
const out = resolve("shots");
await mkdir(out, { recursive: true });

let changed = false;
const site = createServer((request, response) => {
	if (request.url === "/missing.png") {
		response.statusCode = 404;
		response.end();
		return;
	}
	response.setHeader("Content-Type", "text/html");
	if (request.url === "/routes") {
		response.end('<!doctype html><title>Saved routes</title><link rel="icon" href="data:,"><h1>Saved routes</h1>');
		return;
	}
	response.end(`<!doctype html><title>Trail planner</title><meta name="viewport" content="width=device-width">
		<style>body{margin:0;font:16px/1.5 system-ui;color:#1c2b24;background:#f5f7f2}header{padding:16px 24px;background:#fff;border-bottom:1px solid #dfe5da}
		main{padding:32px 24px;max-width:720px}h1{font-size:32px;line-height:1.15;margin:0 0 12px}button{padding:10px 18px;border:0;border-radius:8px;background:${changed ? "#3958cf" : "#2f6b4a"};color:#fff;font:inherit}${changed ? "main{min-width:480px}" : ""}</style>
		<header><b>Trail planner</b></header><main><h1>Find your next walk</h1><p>Forty marked routes, sorted by how long you have.</p><button id="explore">Explore routes</button></main>
		<script>console.log("routes loaded: 40");console.warn("map tiles are slow");console.error("Failed to load avatar.png")${changed ? ';console.error("TypeError: routes.map is not a function")' : ""}</script><img src="/missing.png" hidden>`);
});
await new Promise<void>((done) => site.listen(Number(process.env.SHOT_SITE_PORT ?? 0), "127.0.0.1", done));
const address = site.address();
if (!address || typeof address === "string") throw new Error("The site has no port");
const url = `http://127.0.0.1:${address.port}/`;

const cleanups: (() => unknown)[] = [];
const plugins = [await pluginRoot({ after: (done: () => unknown) => cleanups.push(done) })];
if (values.theme) plugins.push(resolve(values.theme));
const server = await testServer(
	{ ...localServer, plugins: [...plugins, TEST_MODEL_PROVIDER], idleMs: 60_000 },
	context,
);
const browser = await chromium.launch({ channel: "chromium" });
try {
	const { token, path } = await session(server, url, true);
	const origin = `http://127.0.0.1:${server.port}`;
	const page = await browser.newPage({
		viewport: { width: 1360, height: 820 },
		storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: SIGN_IN_STORAGE, value: token }] }] },
	});
	page.setDefaultTimeout(10_000);
	await page.goto(origin + path, { timeout: 30000 });
	await page.getByRole("textbox", { name: "Message", exact: true }).fill("Open the trail planner");
	await page.getByRole("button", { name: "Send", exact: true }).click();
	await page.getByText("Navigation complete", { exact: true }).waitFor();
	await page.getByRole("img", { name: "Browser page" }).waitFor();
	await page.waitForTimeout(800);
	await page.getByRole("textbox", { name: "Message", exact: true }).fill("Click Explore routes");
	await page.getByRole("button", { name: "Send", exact: true }).click();
	const click = page.locator('[data-pi-action="click"] svg');
	await click.waitFor();
	await page.waitForTimeout(140);
	await page.locator("[data-browser-pane]").screenshot({ path: join(out, `${values.name}-click.png`) });
	await page.getByText("Clicked explore", { exact: true }).waitFor();
	if (values.audit || values.settings) {
		const pane = page.locator("[data-browser-pane]");
		await pane.evaluate((el) =>
			Object.assign(el.style, {
				position: "fixed",
				inset: "40px auto auto 20px",
				height: "760px",
				background: "var(--semantic-color-background-canvas)",
				zIndex: "1000",
			}),
		);
		for (const width of [280, 320, 360, 420, 600, 900]) {
			await pane.evaluate((el, w) => {
				el.style.width = `${w}px`;
			}, width);
			await page.emulateMedia({ colorScheme: width <= 320 ? "dark" : "light" });
			await page.waitForTimeout(550);
			await pane.getByRole("button", { name: "More browser actions" }).click();
			const menu = page.getByRole("menu");
			if (values.settings) {
				await menu.getByText("Browser settings").click();
				const settings = page.getByRole("dialog", { name: "Browser library" });
				await settings.getByRole("button", { name: "Save settings" }).waitFor();
				await settings.screenshot({ path: join(out, `${values.name}-settings-${width}.png`) });
				await settings.getByLabel("Restore open tabs").uncheck();
				await settings.getByRole("button", { name: "Save settings" }).click();
				await settings.getByRole("alert").waitFor();
				if (
					await settings.evaluate(
						(el) =>
							el.getBoundingClientRect().width > el.closest("[data-browser-pane]")!.clientWidth + 1 ||
							[...el.querySelectorAll("form,div")].some((d) => d.scrollWidth > d.clientWidth + 1),
					)
				)
					throw new Error(`Settings overflow at ${width}`);
				await settings.screenshot({ path: join(out, `${values.name}-confirm-${width}.png`) });
				await page.keyboard.press("Escape");
				await settings.waitFor({ state: "detached" });
				continue;
			}
			await menu.getByText("Verify changes").waitFor();
			await menu.screenshot({ path: join(out, `${values.name}-menu-${width}.png`) });
			await menu.getByText("Accessibility audit").click();
			const audit = page.getByRole("dialog", { name: "Accessibility audit" });
			await audit.getByRole("button", { name: "Recheck" }).waitFor();
			await audit.locator("summary").first().click();
			if (
				await audit.evaluate(
					(el) =>
						el.getBoundingClientRect().width > el.closest("[data-browser-pane]")!.clientWidth + 1 ||
						el.scrollWidth > el.clientWidth + 1 ||
						[...el.querySelectorAll("div")].some((d) => d.scrollWidth > d.clientWidth + 1),
				)
			)
				throw new Error(`Audit overflow at ${width}`);
			await audit.screenshot({ path: join(out, `${values.name}-report-${width}.png`) });
			await page.keyboard.press("Escape");
		}
	} else if (values.checks || values.core) {
		await page.getByRole("textbox", { name: "Message", exact: true }).fill("Open saved routes in a second tab");
		await page.getByRole("button", { name: "Send", exact: true }).click();
		await page.getByText("Routes ready", { exact: true }).waitFor();
		await matrix(page);
	} else if (values.matrix || values.controls) await matrix(page);
	else await shots(page);
	if (server.errors.length || server.pageErrors.length)
		throw new AggregateError([...server.errors, ...server.pageErrors], "Pi Roam reported errors during screenshots");
} finally {
	await browser.close();
	await server.close(context);
	site.closeAllConnections();
	site.close();
	for (const done of cleanups) await done();
}

async function shots(page: Page) {
	async function shoot(name: string) {
		for (const colorScheme of ["light", "dark"] as const) {
			await page.emulateMedia({ colorScheme });
			await page.waitForTimeout(500);
			const wide = await page.evaluate(() => {
				const pane = document.querySelector("[data-browser-pane]");
				if (!pane || pane.scrollWidth <= pane.clientWidth) return;
				const edge = pane.getBoundingClientRect().right;
				return [...pane.querySelectorAll("*")]
					.filter((part) => part.getBoundingClientRect().right > edge)
					.map((part) => part.outerHTML.slice(0, 90));
			});
			if (wide) console.error(`${name}: wider than the pane`, wide);
			await page.screenshot({ path: join(out, `${values.name}-${name}-${colorScheme}.png`) });
		}
	}
	await page.screenshot({ path: join(out, `${values.name}-agent-light.png`) });
	const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
	await shoot("page");
	await button("More browser actions").click();
	await shoot("more");
	await page.getByRole("menuitem", { name: "Bookmarks and history" }).click();
	await button("Bookmark page").click();
	await button("Remove bookmark").waitFor();
	await shoot("bookmarks");
	await button("History").click();
	await shoot("history");
	await button("Devices").click();
	await page.getByLabel("Device name").fill("Work phone");
	await button("Save device").click();
	await page.getByText("Device saved", { exact: true }).waitFor();
	await shoot("devices");
	await page
		.getByRole("dialog", { name: "Browser library" })
		.getByRole("button", { name: "Settings", exact: true })
		.click();
	await shoot("settings");
	await button("Close browser library").click();
	const screen = page.getByRole("application", { name: "Interactive browser" });
	await screen.click({ button: "right", position: { x: 90, y: 230 } });
	await shoot("menu");
	await page.getByRole("menuitem", { name: "Ask Pi about this…" }).click();
	await page.getByRole("textbox", { name: "Message about this element" }).fill("Where does this button lead?");
	await shoot("ask");
	await button("Cancel").click();
	await button("Take over").waitFor();
	await button("Developer tools").click();
	await shoot("console");
	await button("Analyze").click();
	await page.getByRole("textbox", { name: "Diagnostics to share" }).waitFor();
	await shoot("analysis");
	await button("Close diagnostics").click();
	await button("Network").click();
	await shoot("network");
	await page.locator("pre button").first().click();
	await page.getByText("Request headers").waitFor();
	await shoot("request");
	await button("Close diagnostics").click();
	await button("Developer tools").click();
	await page.waitForTimeout(500);
	async function screenshot() {
		await button("More browser actions").click();
		await page.getByRole("menuitem", { name: "Take screenshot" }).click();
		await page.getByRole("img", { name: "Screenshot preview" }).waitFor();
	}
	await screenshot();
	await button("Keep as before").click();
	await button("Close screenshot").click();
	await screen.click({ button: "right", position: { x: 90, y: 230 } });
	await page.getByRole("menuitem", { name: "Inspect", exact: true }).click();
	await button("Copy CSS").waitFor();
	await shoot("inspector");
	await button("Edit CSS").click();
	await page.getByRole("textbox", { name: "Background", exact: true }).fill("#3958CF");
	await page.getByRole("textbox", { name: "Radius", exact: true }).fill("22px");
	await page.getByRole("textbox", { name: "Padding", exact: true }).fill("12px 26px");
	await page.getByText(/3 changed/).waitFor();
	await page.getByText(/^\d+ . 48$/).waitFor();
	await shoot("css");
	await screenshot();
	await button("Compare").click();
	await shoot("changes");
	await button("Close screenshot").click();
	const pane = page.locator("[data-browser-pane]");
	await pane.evaluate((el) => {
		el.style.maxWidth = "320px";
	});
	await page.waitForTimeout(250);
	await pane.screenshot({ path: join(out, `${values.name}-narrow.png`) });
	await pane.evaluate((el) => {
		el.style.maxWidth = "";
	});
	await button("Resume").click();
	await button("Take over").waitFor();
	const responsive = button(/^Responsive mode, \d+ × \d+/);
	await responsive.click();
	await shoot("viewport");
	await responsive.click();
	await button("Annotate").click();
	await screen.click();
	await page.getByRole("textbox", { name: "Comment", exact: true }).fill("Make this warmer");
	await shoot("annotate");
	await button("Cancel").click();
	await button("Annotate").click();
	await responsive.click();
	await button("Desktop 1280 × 800").click();
	await page.waitForTimeout(400);
	await shoot("desktop");
	await button("Fit pane").click();
	await button("Zoom out").click();
	await button("Zoom out").click();
	await responsive.click();
	await button("New tab").click();
	await page.getByText("Open a page").waitFor();
	// A look at the ports of this device takes a second.
	await page.waitForTimeout(1500);
	await shoot("suggestions");
	await page.keyboard.press("Escape");
	await shoot("start");
	await button("Trail planner").click({ button: "right" });
	await shoot("tab-menu");
	await page.keyboard.press("Escape");
	await page.getByLabel("Address", { exact: true }).fill("localhost:65530");
	await page.keyboard.press("Enter");
	await page.getByRole("alert").waitFor();
	await button("Resume").click();
	await shoot("error");
	await button("Trail planner").click();
	await button("More browser actions").click();
	await page.getByRole("menuitem", { name: "Take screenshot" }).click();
	await page.getByRole("img", { name: "Screenshot preview" }).waitFor();
	await shoot("capture");
	await button("Compare").click();
	await shoot("compare");
	await button("Slider").click();
	await shoot("slider");
	await button("Close screenshot").click();
	await button("More browser actions").click();
	await page.getByRole("menuitem", { name: "Responsive preview" }).click();
	await button("Run preview").click();
	await button("Refresh previews").waitFor();
	await shoot("responsive");
	await button("Close preview").click();
	await verification(page, shoot);
	await button("More browser actions").click();
	await page.getByRole("menuitem", { name: "Full screen" }).click();
	await page.waitForTimeout(400);
	await button("More browser actions").click();
	await shoot("fullscreen");
}

async function verification(page: Page, shoot: (name: string) => Promise<void>) {
	const dialog = page.getByRole("dialog", { name: "Visual verification" });
	const button = (name: string | RegExp) => dialog.getByRole("button", { name });
	await page.getByRole("button", { name: "More browser actions", exact: true }).click();
	await page.getByRole("menuitem", { name: "Verify changes" }).click();
	await shoot("verify-start");
	await button("Capture before").click();
	await button("Verify changes").waitFor({ timeout: 40_000 });
	await shoot("verify-before");
	changed = true;
	await button("Verify changes").click();
	await button("Run again").waitFor({ timeout: 40_000 });
	await shoot("verify-result");
	await button(/^Mobile/).click();
	await dialog.locator("canvas").waitFor();
	await shoot("verify-highlight");
	await button("Slider").click();
	await dialog.getByRole("slider", { name: "Color tolerance" }).scrollIntoViewIfNeeded();
	await shoot("verify-slider");
	await button(/^Desktop/).click();
	await shoot("verify-desktop");
	// Pi mounts another pane on a phone, so narrow the dialog itself.
	await dialog.evaluate((el) => {
		el.style.width = "320px";
	});
	await shoot("verify-narrow");
	await button("Close verification").click();
	changed = false;
}

async function matrix(page: Page) {
	const pane = page.locator("[data-browser-pane]");
	await pane.evaluate((el) => {
		Object.assign(el.style, {
			position: "fixed",
			inset: "52px auto auto 8px",
			height: "760px",
			background: "var(--semantic-color-background-canvas)",
			zIndex: "1000",
		});
	});
	async function sweep(name: string) {
		for (const width of [280, 320, 360, 390, 420, 480, 600, 768, 900, 1200]) {
			await pane.evaluate((el, w) => {
				el.style.width = `${w}px`;
			}, width);
			for (const colorScheme of ["light", "dark"] as const) {
				await page.emulateMedia({ colorScheme });
				await page.waitForTimeout(350);
				const metrics = await pane.evaluate((el) => [
					el.clientWidth,
					el.scrollWidth,
					...Array.from(
						el.querySelectorAll<HTMLElement>(
							'[data-browser-status],section,form,[data-browser-tools],[data-browser-tools] button[aria-pressed],input[aria-label="Background"]',
						),
					).map((node) => node.scrollWidth - node.clientWidth),
				]);
				if (metrics[0] !== width || metrics[1] > width || metrics.slice(2).some((v) => v > 1))
					throw new Error(JSON.stringify({ name, colorScheme, width, metrics }));
				if (name === "task") {
					const field = pane.getByLabel("Browser task");
					const clipped = await field.evaluate((el) => {
						const box = el.getBoundingClientRect();
						const editor = el.closest("section")!.getBoundingClientRect();
						return box.top < editor.top - 1 || box.bottom > editor.bottom + 1;
					});
					if (clipped) throw new Error(`Task field clipped at ${width} in ${colorScheme}`);
				}
				if (values.controls) {
					const panel = pane.getByRole("region", { name: "Developer tools panel" });
					const failures = await panel.evaluate((root) => {
						const problems: string[] = [];
						for (const el of root.querySelectorAll("button, select, input")) {
							const label = el.getAttribute("aria-label") ?? el.textContent?.trim();
							const box = el.getBoundingClientRect();
							if (["Analyze", "Copy", "Send to Pi"].includes(label ?? "") && box.height < 24)
								problems.push(`${label} is only ${box.height}px tall`);
							if (el instanceof HTMLSelectElement && label !== "Filter by level") {
								const context = document.createElement("canvas").getContext("2d")!;
								const style = getComputedStyle(el);
								context.font = [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
								const text = context.measureText(el.selectedOptions[0].text).width;
								const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
								if (room < text + 20) problems.push(`${label} lacks room for text and arrow`);
							}
						}
						return problems;
					});
					if (failures.length) throw new Error(JSON.stringify({ name, width, colorScheme, failures }));
				}
				const target = name === "palette" ? pane.getByRole("dialog", { name: "Command palette" }) : pane;
				if (
					name === "palette" &&
					(await target.evaluate(
						(el) =>
							el.scrollWidth > el.clientWidth + 1 ||
							el.getBoundingClientRect().width >
								el.parentElement!.closest("[data-browser-pane]")!.clientWidth + 1,
					))
				)
					throw new Error(`Palette overflow at ${width}`);
				await target.screenshot({ path: join(out, `${values.name}-${name}-${width}-${colorScheme}.png`) });
			}
		}
	}
	if (values.core) {
		const address = pane.getByRole("combobox", { name: "Address" });
		await pane.getByRole("application", { name: "Interactive browser" }).focus();
		await page.keyboard.press("Control+l");
		await address.fill("Saved routes");
		await pane.getByRole("option", { name: /Saved routes/ }).waitFor();
		await page.keyboard.press("ArrowDown");
		await pane.getByRole("button", { name: "Resume" }).waitFor();
		await pane.evaluate((el) => {
			el.style.width = "320px";
		});
		await page.evaluate(() => document.fonts.ready);
		const clipped = await pane
			.locator("button[aria-current] span")
			.evaluateAll((labels) =>
				labels.filter((label) => label.scrollWidth > label.clientWidth).map((label) => label.textContent),
			);
		if (clipped.length) throw new Error(`Clipped tab titles at 320px: ${clipped.join(", ")}`);
		await sweep("address");
		await page.keyboard.press("Escape");
		await pane.getByRole("listbox", { name: "Suggestions" }).waitFor({ state: "hidden" });
		await sweep("tabs");
		return;
	}
	if (values.controls) {
		await pane.getByRole("button", { name: "Developer tools", exact: true }).click();
		await pane.getByText("4 / 4", { exact: true }).waitFor();
		await sweep("console");
		await pane.getByRole("button", { name: "Network", exact: true }).click();
		await pane.getByLabel("Filter by method").waitFor();
		await sweep("network");
		return;
	}
	if (values.checks) {
		await pane.getByRole("button", { name: "Developer tools", exact: true }).click();
		await pane.getByRole("button", { name: "Agent", exact: true }).click();
		await pane.getByRole("button", { name: "Review page", exact: true }).click();
		await sweep("task");
		await pane.getByRole("button", { name: "Checks", exact: true }).click();
		await pane.getByRole("button", { name: "Select all", exact: true }).click();
		await sweep("selected");
		await pane.getByRole("button", { name: "Run checks" }).click();
		await pane.getByText("1 of 2 passed").waitFor();
		await sweep("results");
		return;
	}
	await pane.getByRole("application").focus();
	await page.keyboard.press("Control+k");
	await sweep("palette");
	await page.keyboard.press("Escape");
	async function invoke(name: string) {
		await pane.getByRole("application").focus();
		await page.keyboard.press("Control+k");
		await pane.getByRole("combobox", { name: "Command palette" }).fill(name);
		await page.keyboard.press("Enter");
	}
	await invoke("Duplicate tab");
	await pane.locator("li[data-active]").nth(1).waitFor();
	await pane.getByRole("img", { name: "Browser page" }).waitFor();
	await invoke("Split view");
	await pane.getByAltText("Reference page").waitFor();
	await sweep("split");
	await pane.getByRole("button", { name: "Exit split view" }).click();
	await sweep("ungrouped");
	await invoke("New tab group");
	const editor = pane.getByRole("dialog", { name: "New tab group" });
	await editor.getByLabel("Group name").fill("Trail review");
	await editor.getByRole("button", { name: "green" }).click();
	await editor.getByRole("button", { name: "Select all" }).click();
	await editor.screenshot({ path: join(out, `${values.name}-group-editor.png`) });
	await editor.getByRole("button", { name: "Create group" }).click();
	await pane.getByRole("button", { name: "Collapse Trail review" }).waitFor();
	await sweep("groups");
	await pane.getByRole("button", { name: "Collapse Trail review" }).click();
	await pane.getByRole("button", { name: "Expand Trail review" }).waitFor();
	await sweep("collapsed");
	await pane.getByRole("button", { name: "Edit group Trail review" }).click();
	await pane.getByRole("button", { name: "Ungroup tabs" }).click();
	await pane.getByRole("button", { name: "Collapse Trail review" }).waitFor({ state: "detached" });
	await invoke("Close tab");
	await pane.locator("li[data-active]").first().waitFor({ state: "detached" });
	await pane.getByRole("button", { name: "Developer tools", exact: true }).click();
	await sweep("console");
	await pane.getByRole("button", { name: "Agent", exact: true }).click();
	await sweep("agent");
	await pane.getByRole("button", { name: "Resume", exact: true }).click();
	await pane.getByRole("button", { name: "Checks", exact: true }).click();
	await pane.getByRole("button", { name: "Run checks" }).click();
	await pane.getByText(/of 1 passed/).waitFor();
	await sweep("checks");
	await pane.getByRole("button", { name: "Elements" }).click();
	await page.waitForTimeout(500);
	await pane.getByRole("application").click({ position: { x: 90, y: 230 } });
	await pane.getByRole("button", { name: "Edit CSS" }).click();
	await sweep("editor");
}
