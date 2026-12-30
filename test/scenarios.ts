import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright";
import { browserVersion } from "../plugin.ts";
import { ask, scenario, waitForFit } from "./e2e-fixture.ts";

function ui(page: Page) {
	const pane = page.locator("[data-browser-pane]");
	const button = (name: string) => pane.getByRole("button", { name, exact: true });
	const address = pane.getByRole("combobox", { name: "Address", exact: true });
	const screen = pane.getByRole("application", { name: "Interactive browser" });
	const tabs = pane.locator("li[data-active]");
	const menu = async (name: string) => {
		await button("More browser actions").click();
		await page.getByRole("menuitem", { name, exact: true }).click();
	};
	const visit = async (url: string) => {
		await address.fill(url);
		await address.press("Enter");
	};
	const at = async (url: string) =>
		page.waitForFunction(
			(value) => document.querySelector<HTMLInputElement>('[aria-label="Address"]')?.value === value,
			url.replace("http://", ""),
		);
	const second = async (url: string) => {
		await button("New tab").click();
		await tabs.nth(1).waitFor();
		await visit(`${url}/review`);
		await at(`${url}/review`);
		await waitForFit(page);
	};
	return { pane, screen, address, tabs, button, menu, visit, at, second };
}

scenario("navigation", async ({ page, url, site }) => {
	const { screen, at, button } = ui(page);
	await screen.click();
	await at(`${url}/review`);
	await button("Back").click();
	await at(url);
	await button("Forward").click();
	await at(`${url}/review`);
	assert.ok(site.loads >= 1);
});
scenario("recovery", async ({ page, restart, url }) => {
	const { screen, at, menu, button } = ui(page);
	await screen.click();
	await at(`${url}/review`);
	await menu("Bookmarks and history");
	await button("Bookmark page").click();
	await button("Remove bookmark").waitFor();
	const reopened = await restart();
	const next = ui(reopened);
	await reopened.getByRole("tab", { name: "Browser" }).click();
	await next.at(`${url}/review`);
	await waitForFit(reopened);
	await next.menu("Bookmarks and history");
	await next.button("Remove bookmark").waitFor();
});
scenario("errors", async ({ page, url, site }) => {
	const { pane, visit, at, button } = ui(page);
	site.offline = true;
	await visit(`${url}/review`);
	const alert = pane.getByRole("alert");
	await alert.waitFor();
	assert.match(await alert.innerText(), /ERR_EMPTY_RESPONSE|ERR_CONNECTION_RESET|ERR_CONNECTION_CLOSED/);
	site.offline = false;
	await button("Reload").click();
	await alert.waitFor({ state: "hidden" });
	await at(`${url}/review`);
	await waitForFit(page);
	assert.ok(site.loads > 0);
});

scenario("tabs", async ({ page, url }) => {
	const { second, tabs, menu, at, screen } = ui(page);
	await second(url);
	await menu("Pin tab");
	await tabs.first().locator("button[aria-current=true]").waitFor();
	assert.equal(await tabs.first().getAttribute("data-pinned"), "true");
	await menu("Unpin tab");
	await tabs.first().click({ button: "middle" });
	await tabs.first().waitFor({ state: "detached" });
	await at(url);
	await screen.focus();
	await page.keyboard.press("Alt+Shift+t");
	await tabs.nth(1).waitFor();
	await at(`${url}/review`);
});
scenario("palette", async ({ page }) => {
	const { screen, pane } = ui(page);
	await screen.focus();
	await page.keyboard.press("Control+k");
	const field = pane.getByRole("combobox", { name: "Command palette" });
	await field.fill("no-such-command-zzzz");
	await pane.getByText("No matches. Try a shorter search.").waitFor();
	await field.press("Enter");
	assert.ok(await field.isVisible());
	await field.fill("hr");
	await pane.getByRole("option", { name: /Hard reload/ }).waitFor();
	await field.press("Escape");
	await field.waitFor({ state: "hidden" });
	assert.ok(await screen.evaluate((el) => el === document.activeElement));
});
scenario("groups", async ({ page, url }) => {
	const { second, tabs, menu, button } = ui(page);
	await second(url);
	await menu("New tab group");
	const editor = page.getByRole("dialog", { name: "New tab group" });
	await editor.getByLabel("Group name").fill("Đường mòn");
	await editor.getByRole("button", { name: "Select all" }).click();
	await editor.getByRole("button", { name: "Create group" }).click();
	await button("Collapse Đường mòn 2 tabs").click();
	await tabs.nth(1).waitFor({ state: "detached" });
	await button("Expand Đường mòn 2 tabs").click();
	await tabs.nth(1).waitFor();
});
scenario("split", async ({ page, url }) => {
	const { second, menu, button, pane, at } = ui(page);
	await second(url);
	await menu("Split view");
	const reference = pane.getByRole("img", { name: "Reference page" });
	await reference.waitFor();
	await pane.getByLabel("Split layout").selectOption("column");
	const above = async () => {
		const remote = await reference.boundingBox();
		const active = await pane.getByRole("img", { name: "Browser page" }).boundingBox();
		assert.ok(remote && active);
		return remote.y < active.y;
	};
	const original = await above();
	await button("Swap").click();
	assert.notEqual(await above(), original);
	await at(`${url}/review`);
	await pane.getByRole("button", { name: /^Activate / }).click();
	await at(url);
	await reference.waitFor();
	await button("Exit split view").click();
	await reference.waitFor({ state: "detached" });
	await at(url);
});
scenario("workspaces", async ({ page, url }) => {
	const { menu, button, tabs, at } = ui(page);
	await menu("Workspaces");
	const lib = page.getByRole("dialog", { name: "Browser library" });
	await button("Save tabs").click();
	await lib.getByLabel("Workspace name").fill("Review");
	await button("Save workspace").click();
	await lib.getByText("Workspace saved.").waitFor();
	await button("Review").click();
	await button("Open workspace").click();
	await tabs.nth(1).waitFor();
	await at(url);
});
scenario("devtools", async ({ page }) => {
	const { button, pane } = ui(page);
	await button("Developer tools").click();
	await button("Network").click();
	await pane.locator("pre button").first().click();
	const details = page.getByRole("dialog", { name: "Diagnostics" });
	await details.getByText("Response headers").waitFor();
	await details.getByRole("button", { name: "Close diagnostics" }).click();
	await button("Console").click();
	await pane.getByRole("region", { name: "Console messages" }).waitFor();
});
scenario("visual", async ({ page }) => {
	const { button, screen, menu, pane } = ui(page);
	await menu("Take screenshot");
	const dialog = page.getByRole("dialog", { name: "Screenshot" });
	const preview = dialog.getByRole("img", { name: "Screenshot preview" });
	await preview.waitFor();
	assert.ok(await preview.evaluate((el) => (el as HTMLImageElement).naturalWidth > 0));
	await dialog.getByRole("button", { name: "Close screenshot" }).click();
	await button("Annotate").click();
	await screen.click();
	await pane.getByRole("textbox", { name: "Comment", exact: true }).fill("Check contrast");
	await button("Save comment").click();
	await button("Delete comment 1").waitFor();
});
scenario("ai", async ({ page, site }) => {
	const { button } = ui(page);
	await button("Take over").click();
	await button("Resume").waitFor();
	await ask(page, "Evaluate while paused", "First attempt complete");
	assert.equal(site.probes, 0);
	await button("Resume").click();
	await button("Take over").waitFor();
	await ask(page, "Evaluate after resume", "Second attempt complete");
	assert.equal(site.probes, 1);
});
scenario("recorder", async ({ page }) => {
	const { button, screen, pane } = ui(page);
	await button("Take over").click();
	await button("Developer tools").click();
	await button("Recorder").click();
	await button("Record").click();
	await screen.hover();
	await page.mouse.wheel(0, 60);
	await pane
		.getByText(/Scroll 0, 60 px/)
		.first()
		.waitFor();
	await button("Stop").click();
	await button("Replay").click();
	await button("Run steps").click();
	await pane.getByText("Playback complete.").waitFor();
	await button("Remove step 1").click();
	await pane.getByText("0 / 100").waitFor();
	assert.ok(await button("Replay").isDisabled());
});

scenario("accessibility", async ({ page }) => {
	const { pane, screen, menu } = ui(page);
	await screen.focus();
	await page.keyboard.press("Control+l");
	await page.keyboard.press("Escape");
	assert.ok(await screen.evaluate((el) => el === document.activeElement));
	await page.evaluate(await readFile("node_modules/axe-core/axe.min.js", "utf8"));
	const violations = await pane.evaluate(async (element) => {
		const axe = (window as unknown as { axe: typeof import("axe-core") }).axe;
		return (await axe.run(element)).violations.map((v) => v.id);
	});
	assert.deepEqual(violations, []);
	await menu("Accessibility audit");
	const dialog = page.getByRole("dialog", { name: "Accessibility audit" });
	await dialog.getByRole("combobox", { name: "Impact" }).selectOption("serious");
	await dialog.locator("summary").filter({ hasText: "lang attribute" }).first().waitFor();
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "hidden" });
});

scenario("responsive", async ({ page }) => {
	const { pane } = ui(page);
	await pane.evaluate((el) =>
		Object.assign(el.style, { position: "fixed", inset: "52px auto auto 8px", zIndex: "1000" }),
	);
	for (const width of [280, 320, 360, 390, 420, 480, 600, 768, 900, 1200]) {
		for (const height of [380, 760]) {
			await pane.evaluate(
				(el, { width, height }) => Object.assign(el.style, { width: `${width}px`, height: `${height}px` }),
				{ width, height },
			);
			await waitForFit(page);
			for (const colorScheme of ["light", "dark"] as const) {
				await page.emulateMedia({ colorScheme });
				const size = await pane.evaluate((el) => [el.clientWidth, el.scrollWidth, el.clientHeight]);
				assert.deepEqual(size, [width, width, height], `${width}x${height} ${colorScheme}`);
			}
		}
	}
});

scenario("theme", async ({ page }) => {
	const { pane, menu, button } = ui(page);
	// The translucent dialog border can overlap the transient blue agent ring.
	// Capture the idle state, including the frame behind the rounded corners.
	await pane.locator('[data-browser-view][data-control="idle"]').waitFor();
	await menu("Browser settings");
	const dialog = pane.getByRole("dialog", { name: "Browser library" });
	await button("Save settings").waitFor();
	const restore = dialog.getByLabel("Restore open tabs");
	await restore.uncheck();
	await page.evaluate(() => document.fonts.ready);
	for (const width of [900, 320]) {
		await pane.evaluate(
			(el, w) =>
				Object.assign(el.style, {
					position: "fixed",
					inset: "52px auto auto 8px",
					zIndex: "1000",
					width: `${w}px`,
					height: "760px",
				}),
			width,
		);
		await waitForFit(page);
		const captures = new Map<string, Buffer>();
		for (const colorScheme of ["light", "dark", "light"] as const) {
			await page.emulateMedia({ colorScheme });
			await page.mouse.move(0, 0);
			// Let Chromium paint the new media state before sampling the dialog.
			// Keep the first capture and the byte-for-byte round trip assertion.
			await page.evaluate(
				() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
			);
			const png = await dialog.screenshot({ animations: "disabled", caret: "hide" });
			assert.equal(await restore.isChecked(), false);
			assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
			const previous = captures.get(colorScheme);
			if (previous) assert.ok(previous.equals(png), "Settings changed after switching back to light");
			else {
				captures.set(colorScheme, png);
				await compareSnapshot(`settings-${width}-${colorScheme}`, png);
			}
		}
		assert.ok(!captures.get("light")!.equals(captures.get("dark")!), "Theme did not change");
	}
});

scenario("installation", async ({ page }) => {
	const { menu, button } = ui(page);
	await menu("Browser settings");
	const lib = page.getByRole("dialog", { name: "Browser library" });
	const manifest = JSON.parse(await readFile("plugin.json", "utf8"));
	await lib.getByText(`Pi Roam Browser v${manifest.version}`, { exact: true }).waitFor();
	await button("Devices").click();
	await lib.getByLabel("Device name").fill("Installed phone");
	await button("Save device").click();
	await lib.getByText("Device saved").waitFor();
	await button("Close browser library").click();
	await menu("Browser settings");
	await button("Devices").click();
	await lib.getByRole("button", { name: /^Installed phone/ }).waitFor();
	await lib.getByRole("button", { name: "Delete Installed phone", exact: true }).waitFor();
});

async function compareSnapshot(name: string, png: Buffer) {
	const mode = process.env.PI_BROWSER_VISUAL;
	if (!mode) return;
	const directory = join(
		"shots",
		"regression",
		process.env.PI_BROWSER_THEME_ROOT ? "sibling" : "stock",
		browserVersion,
	);
	await mkdir(directory, { recursive: true });
	const file = join(directory, `${name}.png`);
	if (mode === "record") return writeFile(file, png, { flag: "wx" });
	assert.equal(mode, "compare");
	const baseline = await readFile(file);
	if (!baseline.equals(png)) {
		await writeFile(join(directory, `${name}.actual.png`), png);
		assert.fail(`Visual regression in ${file}`);
	}
}

scenario("authentication", async ({ page }) => {
	const { menu, button, pane } = ui(page);
	await menu("Browser settings");
	const dialog = pane.getByRole("dialog", { name: "Browser library" });
	const engine = dialog.getByLabel("Browser engine");
	assert.equal(await engine.inputValue(), "chromium");
	await button("Sign in manually").click();
	await button("Open sign-in window").waitFor();
	assert.equal(await button("Save settings").isDisabled(), true);
	await page.keyboard.press("Escape");
	await button("Sign in manually").waitFor();
	await engine.selectOption("chrome");
	await button("Switch browser").waitFor();
	await button("Cancel").click();
	assert.equal(await engine.inputValue(), "chromium");
	if (process.env.PI_BROWSER_DESKTOP_TEST === "1") {
		await engine.selectOption("chrome");
		await button("Switch browser").click();
		await dialog.waitFor({ state: "detached" });
		await button("Resume").waitFor();
		await waitForFit(page);
		await menu("Browser settings");
		assert.equal(await engine.inputValue(), "chrome");
		await button("Sign in manually").click();
		await button("Open sign-in window").click();
		await pane.getByRole("heading", { name: "Manual sign-in (Pi paused)" }).waitFor();
		assert.equal(await button("Resume").count(), 0);
		assert.equal(await pane.getByRole("img", { name: "Browser page" }).count(), 0);
		assert.equal(await pane.getByRole("combobox", { name: "Address" }).count(), 0);
		assert.equal(await pane.locator("li[data-active]").count(), 0);
	}
});
